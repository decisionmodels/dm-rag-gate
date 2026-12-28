import crypto from "node:crypto";

const DAILY_LIMIT = Number(process.env.FREE_DAILY_LIMIT || 20);
const DAILY_SALT_PREFIX = crypto.randomBytes(16).toString("hex");

// Map<dayKey, Map<ipHash, count>>
const buckets = new Map();

function getClientIp(req) {
  const xff = String(req.headers["x-forwarded-for"] || "");
  if (xff) return xff.split(",")[0].trim();
  return String(req.socket?.remoteAddress || "unknown");
}

function hashIpForDay(ip, day) {
  return crypto.createHmac("sha256", `${DAILY_SALT_PREFIX}:${day}`).update(ip).digest("hex").slice(0, 24);
}

export function checkAndConsumeFreeQuota(req) {
  const day = new Date().toISOString().slice(0, 10);
  // Evict old days (zero IP retention across days)
  for (const k of buckets.keys()) {
    if (k !== day) buckets.delete(k);
  }
  let dayMap = buckets.get(day);
  if (!dayMap) {
    dayMap = new Map();
    buckets.set(day, dayMap);
  }
  const ipHash = hashIpForDay(getClientIp(req), day);
  const current = dayMap.get(ipHash) || 0;
  if (current >= DAILY_LIMIT) {
    return { allowed: false, limit: DAILY_LIMIT, remaining: 0, resetUtc: `${day}T23:59:59Z` };
  }
  dayMap.set(ipHash, current + 1);
  return {
    allowed: true,
    limit: DAILY_LIMIT,
    remaining: Math.max(0, DAILY_LIMIT - (current + 1)),
    resetUtc: `${day}T23:59:59Z`,
  };
}
