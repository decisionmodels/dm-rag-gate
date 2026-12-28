import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.resolve("./data");
const STORE_FILE = path.join(DATA_DIR, "pro-workspaces.json");
const SUBSCRIPTION_CACHE_TTL_MS = 5 * 60 * 1000;
const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);

export const CURRENT_TERMS_VERSION = "RAG-GATE-1.0";
export const CURRENT_DPA_VERSION = "DM-DPA-1.4";

function loadStore() {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
      return {
        by_session: parsed.by_session || {},
        by_token_hash: parsed.by_token_hash || {},
        by_subscription: parsed.by_subscription || {},
        by_workspace: parsed.by_workspace || {},
      };
    }
  } catch {
    // ignore corrupted file
  }
  return { by_session: {}, by_token_hash: {}, by_subscription: {}, by_workspace: {} };
}

let store = loadStore();

function saveStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, STORE_FILE);
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function getWorkspaceBySession(sessionId) {
  const meta = store.by_session[sessionId];
  if (!meta) return null;
  if (meta.workspace_id && store.by_workspace[meta.workspace_id]) {
    return store.by_workspace[meta.workspace_id];
  }
  // Backward compat for older records stored only under by_token_hash
  for (const rec of Object.values(store.by_token_hash)) {
    if (rec.stripe_session_id === sessionId) return rec;
  }
  return null;
}

/**
 * Restart-safe, webhook-order-independent provisioning:
 * - When called from Stripe webhook (`deferReveal: true`), creates/updates the workspace record
 *   with `token_issued: false` (never minting or discarding a raw token before the customer visits).
 * - When called from `/checkout/success` (`deferReveal: false`), if `token_issued` is still false,
 *   mints the `rg_pro_...` token right then, stores ONLY its SHA-256 hash (`token_issued: true`),
 *   and returns `raw_token` ONCE to the paying customer.
 * - Survives container restarts between webhook and success-page redirect; never persists raw tokens.
 */
export function provisionWorkspaceForSession({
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
  const existingRec = getWorkspaceBySession(sessionId);

  if (existingRec) {
    if (customerId && !existingRec.stripe_customer_id) existingRec.stripe_customer_id = customerId;
    if (subscriptionId && !existingRec.stripe_subscription_id) {
      existingRec.stripe_subscription_id = subscriptionId;
      store.by_subscription[subscriptionId] = existingRec.workspace_id;
    }
    if (subscriptionId) {
      applySubscriptionLifecycleUpdate({
        subscriptionId,
        status: subscriptionStatus,
        periodStart,
        periodEnd,
      });
    }

    // Mint & reveal once on the customer's first /checkout/success visit (even across restarts!)
    if (!deferReveal && !existingRec.token_issued) {
      const token = `rg_pro_${crypto.randomBytes(24).toString("hex")}`;
      const tokenHash = hashToken(token);
      existingRec.token_prefix = token.slice(0, 14);
      existingRec.token_hash = tokenHash;
      existingRec.token_issued = true;
      store.by_token_hash[tokenHash] = existingRec;
      store.by_session[sessionId] = {
        workspace_id: existingRec.workspace_id,
        token_prefix: existingRec.token_prefix,
        created_at: existingRec.created_at,
      };
      saveStore();
      return { existing: true, workspace: existingRec, raw_token: token };
    }

    return { existing: true, workspace: store.by_session[sessionId], raw_token: null };
  }

  const nowIso = new Date().toISOString();
  const pStart = Number(periodStart) || Math.floor(Date.now() / 1000);
  const pEnd = Number(periodEnd) || pStart + 30 * 86400;
  const workspaceId = `ws_${crypto.randomBytes(8).toString("hex")}`;

  let rawToken = null;
  let tokenHash = null;
  let tokenPrefix = null;
  let tokenIssued = false;

  if (!deferReveal) {
    rawToken = `rg_pro_${crypto.randomBytes(24).toString("hex")}`;
    tokenHash = hashToken(rawToken);
    tokenPrefix = rawToken.slice(0, 14);
    tokenIssued = true;
  }

  const record = {
    workspace_id: workspaceId,
    stripe_session_id: sessionId,
    stripe_customer_id: customerId || null,
    stripe_subscription_id: subscriptionId || null,
    subscription_status: subscriptionStatus,
    email_domain: emailDomain,
    plan: "pro_50k",
    monthly_quota: 50000,
    used_in_period: 0,
    period_start: pStart,
    period_end: pEnd,
    last_stripe_sync_ms: Date.now(),
    legal_acceptance: {
      terms_version: termsVersion,
      dpa_version: dpaVersion,
      accepted_at_utc: termsAcceptedAt || nowIso,
      channel: "stripe_checkout_clickwrap",
    },
    created_at: nowIso,
    token_prefix: tokenPrefix,
    token_hash: tokenHash,
    token_issued: tokenIssued,
    active: ACTIVE_SUBSCRIPTION_STATUSES.has(subscriptionStatus),
  };

  store.by_workspace[workspaceId] = record;
  store.by_session[sessionId] = {
    workspace_id: record.workspace_id,
    token_prefix: record.token_prefix,
    created_at: record.created_at,
  };
  if (tokenHash) {
    store.by_token_hash[tokenHash] = record;
  }
  if (subscriptionId) {
    store.by_subscription[subscriptionId] = workspaceId;
  }
  saveStore();

  return { existing: false, workspace: record, raw_token: rawToken };
}

export function applySubscriptionLifecycleUpdate({ subscriptionId, status, periodStart, periodEnd }) {
  if (!subscriptionId) return false;
  const ref = store.by_subscription[subscriptionId];
  if (!ref) return false;
  const rec = store.by_workspace[ref] || store.by_token_hash[ref];
  if (!rec) return false;

  rec.subscription_status = status || rec.subscription_status;
  rec.active = ACTIVE_SUBSCRIPTION_STATUSES.has(rec.subscription_status);
  if (periodStart && Number(periodStart) !== Number(rec.period_start)) {
    rec.period_start = Number(periodStart);
    rec.used_in_period = 0;
  }
  if (periodEnd) {
    rec.period_end = Number(periodEnd);
  }
  rec.last_stripe_sync_ms = Date.now();
  saveStore();
  return true;
}

export async function verifyProToken(token, { stripe = null, nowMs = Date.now() } = {}) {
  if (!token || !String(token).startsWith("rg_pro_")) return null;
  const rec = store.by_token_hash[hashToken(token)];
  if (!rec) return null;

  const periodExpired = rec.period_end && nowMs / 1000 >= rec.period_end;
  const cacheStale = !rec.last_stripe_sync_ms || nowMs - rec.last_stripe_sync_ms > SUBSCRIPTION_CACHE_TTL_MS;

  if (stripe && rec.stripe_subscription_id && (cacheStale || periodExpired)) {
    try {
      const sub = await stripe.subscriptions.retrieve(rec.stripe_subscription_id);
      rec.subscription_status = sub.status;
      rec.active = ACTIVE_SUBSCRIPTION_STATUSES.has(sub.status);
      if (sub.current_period_start && Number(sub.current_period_start) !== Number(rec.period_start)) {
        rec.period_start = Number(sub.current_period_start);
        rec.used_in_period = 0;
      }
      if (sub.current_period_end) {
        rec.period_end = Number(sub.current_period_end);
      }
      rec.last_stripe_sync_ms = nowMs;
      saveStore();
    } catch {
      if (periodExpired) {
        return { ok: false, status: 503, reason: "subscription_sync_unavailable", workspace: rec };
      }
    }
  }

  if (!rec.active) {
    return { ok: false, status: 402, reason: "subscription_inactive", workspace: rec };
  }

  if (typeof rec.used_in_period !== "number") {
    rec.used_in_period = Number(rec.used_this_month || 0);
  }

  if (rec.used_in_period >= rec.monthly_quota) {
    return { ok: false, status: 429, reason: "monthly_quota_exceeded", workspace: rec };
  }

  return { ok: true, workspace: rec };
}

export function recordProUsage(workspace) {
  if (!workspace || !workspace.token_hash) return;
  const rec = store.by_token_hash[workspace.token_hash];
  if (!rec) return;
  rec.used_in_period = Number(rec.used_in_period || 0) + 1;
  saveStore();
}

export function reloadStoreForTests() {
  store = loadStore();
}
