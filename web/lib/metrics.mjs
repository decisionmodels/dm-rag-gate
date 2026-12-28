import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.resolve("./data");
const METRICS_FILE = path.join(DATA_DIR, "metrics.json");

function defaultMetrics() {
  return {
    started_at: new Date().toISOString(),
    totals: {
      page_views: 0,
      seo_page_views: 0,
      demo_runs: 0,
      preset_runs: 0,
      custom_runs: 0,
      byok_runs: 0,
      snippet_copies: 0,
      checkout_clicks: 0,
      checkouts_completed: 0,
    },
    by_route: {},
    by_day: {},
  };
}

let state = defaultMetrics();
try {
  if (fs.existsSync(METRICS_FILE)) {
    const loaded = JSON.parse(fs.readFileSync(METRICS_FILE, "utf8"));
    state = { ...defaultMetrics(), ...loaded, totals: { ...defaultMetrics().totals, ...(loaded.totals || {}) } };
  }
} catch {
  // start fresh if corrupted
}

let flushTimer = null;
function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${METRICS_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, METRICS_FILE);
    } catch {
      // non-fatal
    }
  }, 1500);
}

export function isInternalRequest(req) {
  if (!req) return false;
  if (req.headers["x-internal-test"] === "1") return true;
  if (req.query?.internal === "1" || req.query?.qa === "1") return true;
  const ua = String(req.headers["user-agent"] || "").toLowerCase();
  if (
    !ua ||
    ua.includes("healthcheck") ||
    ua.includes("uptime") ||
    ua.includes("playwright") ||
    ua.includes("headlesschrome") ||
    ua.includes("curl/") ||
    ua.includes("python-urllib") ||
    ua.includes("bot") ||
    ua.includes("crawler") ||
    ua.includes("spider")
  ) {
    return true;
  }
  return false;
}

export function recordEvent(eventName, { route = null, internal = false } = {}) {
  if (internal) return;
  const day = new Date().toISOString().slice(0, 10);
  if (Object.prototype.hasOwnProperty.call(state.totals, eventName)) {
    state.totals[eventName] += 1;
  }
  if (!state.by_day[day]) state.by_day[day] = {};
  state.by_day[day][eventName] = (state.by_day[day][eventName] || 0) + 1;
  if (route) {
    state.by_route[route] = (state.by_route[route] || 0) + 1;
  }
  // Keep last 90 days only
  const days = Object.keys(state.by_day).sort();
  if (days.length > 90) {
    for (const old of days.slice(0, days.length - 90)) delete state.by_day[old];
  }
  scheduleFlush();
}

export function getMetricsSnapshot() {
  return state;
}
