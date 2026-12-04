// Summarise a results.jsonl from bench-server.mjs into Markdown tables.
//   node analyze.mjs <results.jsonl>
import { readFileSync } from "node:fs";

const rows = readFileSync(process.argv[2], "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));

const errors = rows.filter((r) => r.error);
const ok = rows.filter((r) => !r.error);

const quantile = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
};
const fmt = (n) => Math.round(n).toLocaleString("en-US");

const variants = ["plain", "cacheWidth", "proxy-warm", "proxy-meta", "proxy-cold"];
const groups = new Map();
for (const r of ok) {
  const key = `${r.profile}|${r.source}|${r.target}|${r.variant}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}

console.log(`${rows.length} rows, ${errors.length} errors\n`);

const verdict = [];
for (const profile of ["local", "4g", "slow4g"]) {
  console.log(`### ${profile}\n`);
  console.log(
    "| Source | Target | Variant | n | Median ms | p10–p90 ms | KB on the wire | Decoded MB |"
  );
  console.log("| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |");
  for (const source of new Set(ok.map((r) => r.source))) {
    for (const target of [1170, 540]) {
      const medians = {};
      for (const v of variants) {
        const g = groups.get(`${profile}|${source}|${target}|${v}`);
        if (!g) continue;
        const t = g.map((r) => r.readyMs);
        medians[v] = quantile(t, 0.5);
        console.log(
          `| ${source} | ${target} | ${v} | ${g.length} | ${fmt(medians[v])} | ${fmt(quantile(t, 0.1))}–${fmt(quantile(t, 0.9))} | ${fmt(g[0].bytes / 1024)} | ${(g[0].decodedBytes / 1048576).toFixed(1)} |`
        );
      }
      if (profile !== "local") {
        verdict.push({
          profile,
          source,
          target,
          plain: medians.plain,
          warm: medians["proxy-warm"],
          // a cell missing plain or warm rows is missing data, not a lost race
          missing: medians.plain === undefined || medians["proxy-warm"] === undefined,
          pass: medians["proxy-warm"] < medians.plain,
        });
      }
    }
  }
  console.log();
}

console.log("### Pass rule\n");
console.log("| Link | Source | Target | plain median ms | proxy-warm median ms | Speedup | Pass |");
console.log("| --- | --- | ---: | ---: | ---: | ---: | --- |");
for (const v of verdict) {
  if (v.missing) {
    console.log(`| ${v.profile} | ${v.source} | ${v.target} | — | — | — | no data |`);
    continue;
  }
  console.log(
    `| ${v.profile} | ${v.source} | ${v.target} | ${fmt(v.plain)} | ${fmt(v.warm)} | ${(v.plain / v.warm).toFixed(1)}× | ${v.pass ? "yes" : "NO"} |`
  );
}
const overall = verdict.some((v) => v.missing)
  ? "INCOMPLETE"
  : verdict.every((v) => v.pass)
    ? "PASS"
    : "FAIL";
console.log(`\nOverall: ${overall}`);
if (errors.length) console.log("\nErrors:", errors.map((e) => `${e.id}:${e.error}`).join(", "));
