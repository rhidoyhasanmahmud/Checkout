// One-to-one embedding checks only. Synthetic vectors cannot test presentation attacks.
const fs = require("node:fs");
const path = require("node:path");
const { cosine, threshold } = require("../lib/match.mjs");

const args = process.argv.slice(2);
const root = args[0];
const source = args[1];
if (!root || !["synthetic", "consented"].includes(source))
  throw new Error("Specify a directory and source (synthetic or consented)");
function read(folder) {
  const dir = path.join(root, folder);
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const rows = JSON.parse(fs.readFileSync(path.join(dir, name)));
      if (!rows.length) throw new Error("Empty sample set");
      return [name, rows];
    });
}
const users = read("genuine");
const dim = users[0][1][0].length;
function check(v) {
  if (!Array.isArray(v) || v.length !== dim || !dim || !v.every(Number.isFinite) || !Math.hypot(...v))
    throw new Error("Invalid vector");
}
const reference = new Map();
const counts = { falseReject: [0, 0], falseAccept: [0, 0], spoofSimilarityAccept: [0, 0] };
function score(key, probe, template) {
  check(probe);
  const matched = cosine(probe, template) >= threshold;
  counts[key][0] += Number(key === "falseReject" ? !matched : matched);
  counts[key][1]++;
}
for (const [name, rows] of users) {
  if (rows.length < 2) throw new Error("Separate enrollment and probe samples required");
  const cut = Math.ceil(rows.length / 2);
  const training = rows.slice(0, cut);
  training.forEach(check);
  const mean = training[0].map((_, j) => training.reduce((sum, v) => sum + v[j], 0) / cut);
  check(mean);
  reference.set(name, mean);
  for (const v of rows.slice(cut)) score("falseReject", v, mean);
}
for (const [name, rows] of read("spoof")) {
  if (!reference.has(name)) throw new Error("Unknown spoof target");
  for (const v of rows) score("spoofSimilarityAccept", v, reference.get(name));
}
// A predetermined single claim per impostor identity. Never select its nearest template.
const impostors = read("impostors");
impostors.forEach(([name, rows], i) => {
  if (reference.has(name)) throw new Error("Identity overlap");
  for (const v of rows) score("falseAccept", v, reference.get(users[i % users.length][0]));
});
const results = {};
for (const [k, [events, trials]] of Object.entries(counts)) {
  if (!trials) throw new Error("No trials for " + k);
  results[k] = { events, trials, rate: events / trials };
}
console.log(
  JSON.stringify(
    {
      source,
      threshold,
      subjects: users.length,
      impostors: impostors.length,
      mode: "one-to-one embedding similarity only",
      livenessEvaluated: false,
      results,
    },
    null,
    2,
  ),
);
