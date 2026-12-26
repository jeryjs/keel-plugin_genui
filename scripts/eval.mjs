// Scores tagged eval runs from exported usage stats (spec 11).
//   node scripts/eval.mjs <usage.json|storage.json> --since <ms|ISO> [--until <ms|ISO>] [--label "DeepSeek, pi, /genui"] [--skip 1] [--conv <hash>]
// Several runs side by side: repeat the group after `--`:
//   node scripts/eval.mjs usage.json --since A --label base -- --since B --label tuned
// Input: a JSON array of usage entries (op "usage" with raw: true), or Keel's
// plugin-data/genui/storage.json (entries under "usage").
import { readFileSync } from "node:fs";
import { report, score } from "./eval-score.mjs";

const [file, ...rest] = process.argv.slice(2);
if (!file) {
  console.error("usage: node scripts/eval.mjs <usage.json> --since <time> [--until <time>] [--label text] [--skip n] [--conv hash] [-- ...next run]");
  process.exit(2);
}
const raw = JSON.parse(readFileSync(file, "utf8"));
const entries = Array.isArray(raw) ? raw : Array.isArray(raw.usage) ? raw.usage : [];
const { prompts } = JSON.parse(readFileSync(new URL("../eval/prompts.json", import.meta.url), "utf8"));
const time = (v) => (/^\d+$/.test(v) ? Number(v) : Date.parse(v));

const groups = [[]];
for (const a of rest.filter((x) => x !== "--json")) a === "--" ? groups.push([]) : groups.at(-1).push(a);
const runs = groups.map((args) => {
  const o = {};
  for (let i = 0; i < args.length; i += 2) o[args[i].replace(/^--/, "")] = args[i + 1];
  const until = o.until ? time(o.until) : Infinity;
  return score(prompts, entries.filter((e) => e.t <= until), { since: o.since ? time(o.since) : 0, label: o.label ?? "", skip: Number(o.skip ?? 0), conv: o.conv });
});
console.log(report(runs));
if (process.argv.includes("--json")) console.log(JSON.stringify(runs, null, 2));