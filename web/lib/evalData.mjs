import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CANDIDATE_PATHS = [
  path.resolve(__dirname, "../eval/results.json"),
  path.resolve(__dirname, "../data/eval-results.json"),
  path.resolve(__dirname, "../../eval/results.json"),
];

export function loadVerifiedEvalResults() {
  for (const p of CANDIDATE_PATHS) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
        if (parsed && parsed.dataset_size >= 50 && parsed.measured_at_utc) {
          return parsed;
        }
      }
    } catch {
      // continue
    }
  }
  return null;
}
