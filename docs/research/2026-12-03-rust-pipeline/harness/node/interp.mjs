// node interp.mjs <sweep.json> <encoder name in the json> <ssim2|bp> <extra env JSON> <cmd template...>
// Bytes at the exact matched target: encodes at integer qualities around the sweep's pick until
// two of them bracket the target score, then interpolates bytes linearly in the score.
// Prints one line per reference and the median ratio to the shipped bytes.
import fs from "node:fs";
import { execFileSync as x } from "node:child_process";
import { BIN, NODE, SCRATCH } from "./common.mjs";

const [file, name, metricName, envJson, ...tpl] = process.argv.slice(2);
const env = { ...process.env, ...JSON.parse(envJson || "{}") };
const sh = (cmd, args) => x(cmd, args, { encoding: "utf8", env }).trim();
const col = metricName === "bp" ? 2 : 0;
// higher is better for SSIMULACRA2, lower for butteraugli; normalise so higher is better
const sign = metricName === "bp" ? -1 : 1;
const rows = JSON.parse(fs.readFileSync(file, "utf8"));
const ratios = [];
for (const row of rows) {
  const ref = `${SCRATCH}/refs/${row.ref}.png`;
  const target = sign * (metricName === "bp" ? row.shipped.bp : row.shipped.ssim2);
  const cache = new Map();
  const point = (q) => {
    if (!cache.has(q)) {
      const out = `${SCRATCH}/out/interp_${process.pid}.avif`;
      const args = tpl.map((a) =>
        a.replace("{bin}", BIN).replace("{q}", q).replace("{out}", out).replace("{ref}", ref)
      );
      const bytes = +sh(args[0], args.slice(1)).split(/\s+/)[0];
      sh("node", [`${NODE}/decode.mjs`, out, `${out}.png`]);
      const score = sign * Number(sh(BIN, ["metric", ref, `${out}.png`]).split(" ")[col]);
      cache.set(q, { q, bytes, score });
    }
    return cache.get(q);
  };
  let lo = point(row[name].q);
  let hi = lo;
  // walk down until below target, up until above (bounded)
  for (let q = lo.q; lo.score > target && q > 1 && lo.q - q < 8;) lo = point(--q);
  for (let q = hi.q; hi.score < target && q < 100 && q - hi.q < 8;) hi = point(++q);
  if (lo.score > target) hi = lo;
  if (hi.score < target) lo = hi;
  const bytes =
    hi.score === lo.score
      ? (lo.bytes + hi.bytes) / 2
      : lo.bytes + ((hi.bytes - lo.bytes) * (target - lo.score)) / (hi.score - lo.score);
  const ratio = bytes / row.shipped.bytes;
  ratios.push(ratio);
  console.log(
    `${row.ref} ${Math.round(bytes)} ${(ratio - 1 >= 0 ? "+" : "") + ((ratio - 1) * 100).toFixed(1)}% (q ${lo.q}..${hi.q})`
  );
}
ratios.sort((a, b) => a - b);
const med = (ratios[4] + ratios[5]) / 2;
console.log(`median ${(med - 1 >= 0 ? "+" : "") + ((med - 1) * 100).toFixed(1)}% vs shipped`);
