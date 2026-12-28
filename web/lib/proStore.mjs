import crypto from "node:crypto";
import pg from "pg";

const SUBSCRIPTION_CACHE_TTL_MS = 5 * 60 * 1000;
const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);
let pool;

export const CURRENT_TERMS_VERSION = "RAG-GATE-1.0";
export const CURRENT_DPA_VERSION = "DM-DPA-1.4";

function database() {
  if (!process.env.DATABASE_URL) throw new Error("Pro workspace database is not configured");
  if (!pool) {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000, max: 5, allowExitOnIdle: true });
    pool.on("error", () => console.error("Pro workspace database connection closed"));
  }
  return pool;
}

export async function initializeProStore() {
  await transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(1)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS pro_workspaces (
        session_id text PRIMARY KEY,
        subscription_id text UNIQUE,
        token_hash text UNIQUE,
        record jsonb NOT NULL
      )
    `);
  });
}

async function transaction(fn) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function subscriptionPeriod(subscription) {
  const item = subscription.items?.data?.[0];
  return {
    periodStart: subscription.current_period_start ?? item?.current_period_start,
    periodEnd: subscription.current_period_end ?? item?.current_period_end,
  };
}

function updateLifecycle(record, { status, periodStart, periodEnd, eventCreated }) {
  if (record.subscription_status === "canceled" && status !== "canceled") return;
  if (eventCreated && eventCreated < (record.last_stripe_event_created || 0)) return;
  if (periodStart && Number(periodStart) < Number(record.period_start)) return;
  if (periodStart && Number(periodStart) !== Number(record.period_start)) {
    record.period_start = Number(periodStart);
    record.used_in_period = 0;
  }
  if (periodEnd) record.period_end = Number(periodEnd);
  record.subscription_status = status || record.subscription_status;
  record.active = ACTIVE_SUBSCRIPTION_STATUSES.has(record.subscription_status);
  record.last_stripe_sync_ms = Date.now();
  if (eventCreated) record.last_stripe_event_created = eventCreated;
}

async function save(client, record) {
  await client.query(
    "UPDATE pro_workspaces SET subscription_id=$2, token_hash=$3, record=$4 WHERE session_id=$1",
    [record.stripe_session_id, record.stripe_subscription_id, record.token_hash, record]
  );
}

// Stripe's webhook may create the workspace first. Only the success page can issue its token.
export async function provisionWorkspaceForSession({
  sessionId,
  customerId,
  subscriptionId,
  emailDomain = null,
  periodStart = null,
  periodEnd = null,
  subscriptionStatus = "active",
  termsVersion = CURRENT_TERMS_VERSION,
  dpaVersion = CURRENT_DPA_VERSION,
  termsAcceptedAt = null,
  deferReveal = false,
}) {
  const nowIso = new Date().toISOString();
  const start = Number(periodStart) || Math.floor(Date.now() / 1000);
  const initial = {
    workspace_id: `ws_${crypto.randomBytes(8).toString("hex")}`,
    stripe_session_id: sessionId,
    stripe_customer_id: customerId || null,
    stripe_subscription_id: subscriptionId || null,
    subscription_status: subscriptionStatus,
    email_domain: emailDomain,
    plan: "pro_50k",
    monthly_quota: 50000,
    used_in_period: 0,
    period_start: start,
    period_end: Number(periodEnd) || start + 30 * 86400,
    last_stripe_sync_ms: Date.now(),
    legal_acceptance: {
      terms_version: termsVersion,
      dpa_version: dpaVersion,
      accepted_at_utc: termsAcceptedAt || nowIso,
      channel: "stripe_checkout_clickwrap",
    },
    created_at: nowIso,
    token_prefix: null,
    token_hash: null,
    token_issued: false,
    active: ACTIVE_SUBSCRIPTION_STATUSES.has(subscriptionStatus),
  };

  return transaction(async (client) => {
    const inserted = await client.query(
      "INSERT INTO pro_workspaces (session_id, subscription_id, record) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
      [sessionId, subscriptionId || null, initial]
    );
    const existing = inserted.rowCount === 0;
    const { rows: [row] } = await client.query(
      "SELECT record FROM pro_workspaces WHERE session_id=$1 FOR UPDATE", [sessionId]
    );
    if (!row) throw new Error("Subscription is already linked to a different Checkout session");
    const { record } = row;
    record.stripe_customer_id ||= customerId || null;
    record.stripe_subscription_id ||= subscriptionId || null;

    let raw_token = null;
    if (!deferReveal && !record.token_issued) {
      raw_token = `rg_pro_${crypto.randomBytes(24).toString("hex")}`;
      record.token_prefix = raw_token.slice(0, 14);
      record.token_hash = hashToken(raw_token);
      record.token_issued = true;
    }
    await save(client, record);
    return { existing, workspace: record, raw_token };
  });
}

export async function applySubscriptionLifecycleUpdate({ subscriptionId, status, periodStart, periodEnd, eventCreated }) {
  if (!subscriptionId) return false;
  return transaction(async (client) => {
    const { rows: [row] } = await client.query(
      "SELECT record FROM pro_workspaces WHERE subscription_id=$1 FOR UPDATE", [subscriptionId]
    );
    if (!row) return false;
    updateLifecycle(row.record, { status, periodStart, periodEnd, eventCreated });
    await save(client, row.record);
    return true;
  });
}

function checkWorkspace(record) {
  if (!record.active) return { ok: false, status: 402, reason: "subscription_inactive", workspace: record };
  if (record.used_in_period >= record.monthly_quota) {
    return { ok: false, status: 429, reason: "monthly_quota_exceeded", workspace: record };
  }
  return { ok: true, workspace: record };
}

export async function verifyProToken(token, { stripe = null, nowMs = Date.now() } = {}) {
  if (typeof token !== "string" || !token.startsWith("rg_pro_")) return null;
  const tokenHash = hashToken(token);
  const { rows: [row] } = await database().query("SELECT record FROM pro_workspaces WHERE token_hash=$1", [tokenHash]);
  if (!row) return null;
  let record = row.record;

  const periodExpired = nowMs / 1000 >= record.period_end;
  const cacheStale = nowMs - record.last_stripe_sync_ms > SUBSCRIPTION_CACHE_TTL_MS;
  if (stripe && record.stripe_subscription_id && (cacheStale || periodExpired)) {
    let sub;
    try {
      sub = await stripe.subscriptions.retrieve(record.stripe_subscription_id);
    } catch {
      if (!periodExpired) return checkWorkspace(record);
      return { ok: false, status: 503, reason: "subscription_sync_unavailable", workspace: record };
    }
    record = await transaction(async (client) => {
      const { rows: [latest] } = await client.query(
        "SELECT record FROM pro_workspaces WHERE token_hash=$1 FOR UPDATE", [tokenHash]
      );
      // A webhook may have committed while Stripe was in flight.
      if (latest.record.last_stripe_sync_ms === record.last_stripe_sync_ms) {
        updateLifecycle(latest.record, { status: sub.status, ...subscriptionPeriod(sub) });
        await save(client, latest.record);
      }
      return latest.record;
    });
  }
  return checkWorkspace(record);
}

export async function recordProUsage(workspace) {
  return transaction(async (client) => {
    const { rows: [{ record }] } = await client.query(
      "SELECT record FROM pro_workspaces WHERE token_hash=$1 FOR UPDATE", [workspace.token_hash]
    );
    const verified = checkWorkspace(record);
    if (!verified.ok) return verified;
    record.used_in_period += 1;
    await save(client, record);
    return verified;
  });
}

export async function refundProUsage(workspace) {
  await transaction(async (client) => {
    const { rows: [row] } = await client.query(
      "SELECT record FROM pro_workspaces WHERE token_hash=$1 FOR UPDATE", [workspace.token_hash]
    );
    if (!row || row.record.period_start !== workspace.period_start) return;
    row.record.used_in_period = Math.max(0, row.record.used_in_period - 1);
    await save(client, row.record);
  });
}

// Idempotent import of the previous JSON store. by_workspace held the latest counters.
export async function importLegacyProStore(legacy) {
  const records = new Map(
    Object.entries(legacy.by_token_hash || {}).map(([hash, record]) => [
      record.workspace_id, { ...record, token_hash: hash, token_issued: true },
    ])
  );
  for (const [id, record] of Object.entries(legacy.by_workspace || {})) {
    const tokenRecord = records.get(id);
    const workspace = { ...tokenRecord, ...record };
    if (tokenRecord) {
      // The old JSON writer held two copies of issued workspaces. After a reload
      // either copy could have the latest Stripe period or usage counter.
      if (Number(tokenRecord.period_start) > Number(record.period_start)) {
        Object.assign(workspace, tokenRecord);
      } else if (Number(tokenRecord.period_start) === Number(record.period_start)) {
        workspace.used_in_period = Math.max(
          Number(record.used_in_period ?? record.used_this_month ?? 0),
          Number(tokenRecord.used_in_period ?? tokenRecord.used_this_month ?? 0)
        );
        if (Number(tokenRecord.last_stripe_sync_ms) > Number(record.last_stripe_sync_ms)) {
          workspace.last_stripe_sync_ms = tokenRecord.last_stripe_sync_ms;
          workspace.subscription_status = tokenRecord.subscription_status;
          workspace.active = tokenRecord.active;
          workspace.period_end = tokenRecord.period_end;
        }
      }
    }
    records.set(id, workspace);
  }
  return transaction(async (client) => {
    let imported = 0;
    for (const record of records.values()) {
      record.used_in_period = Number(record.used_in_period ?? record.used_this_month ?? 0);
      record.token_issued = Boolean(record.token_hash);
      const result = await client.query(
        "INSERT INTO pro_workspaces (session_id, subscription_id, token_hash, record) VALUES ($1,$2,$3,$4) ON CONFLICT (session_id) DO NOTHING",
        [record.stripe_session_id, record.stripe_subscription_id ?? null, record.token_hash ?? null, record]
      );
      imported += result.rowCount;
    }
    return imported;
  });
}
