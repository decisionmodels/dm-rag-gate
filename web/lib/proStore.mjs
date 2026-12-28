import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.resolve("./data");
const STORE_FILE = path.join(DATA_DIR, "pro-workspaces.json");

function loadStore() {
  try {
    if (fs.existsSync(STORE_FILE)) {
      return JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    }
  } catch {
    // ignore
  }
  return { by_session: {}, by_token_hash: {} };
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

export function provisionWorkspaceForSession({ sessionId, customerId, subscriptionId, emailDomain = null }) {
  if (store.by_session[sessionId]) {
    return { existing: true, workspace: store.by_session[sessionId] };
  }
  const token = `rg_pro_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashToken(token);
  const record = {
    workspace_id: `ws_${crypto.randomBytes(8).toString("hex")}`,
    stripe_session_id: sessionId,
    stripe_customer_id: customerId || null,
    stripe_subscription_id: subscriptionId || null,
    email_domain: emailDomain,
    plan: "pro_50k",
    monthly_quota: 50000,
    used_this_month: 0,
    month_key: new Date().toISOString().slice(0, 7),
    created_at: new Date().toISOString(),
    token_prefix: token.slice(0, 14),
    token_hash: tokenHash,
    active: true,
  };
  store.by_session[sessionId] = { workspace_id: record.workspace_id, token_prefix: record.token_prefix, created_at: record.created_at };
  store.by_token_hash[tokenHash] = record;
  saveStore();
  return { existing: false, workspace: record, raw_token: token };
}

export function verifyProToken(token) {
  if (!token || !String(token).startsWith("rg_pro_")) return null;
  const rec = store.by_token_hash[hashToken(token)];
  if (!rec || !rec.active) return null;
  const monthKey = new Date().toISOString().slice(0, 7);
  if (rec.month_key !== monthKey) {
    rec.month_key = monthKey;
    rec.used_this_month = 0;
  }
  if (rec.used_this_month >= rec.monthly_quota) {
    return { ok: false, reason: "monthly_quota_exceeded", workspace: rec };
  }
  rec.used_this_month += 1;
  saveStore();
  return { ok: true, workspace: rec };
}
