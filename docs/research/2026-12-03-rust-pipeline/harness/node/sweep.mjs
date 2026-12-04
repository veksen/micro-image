// node sweep.mjs <format> <encoderSpec...>
// For each reference, finds the quality at which each candidate encoder lands within
// ±0.5 SSIMULACRA2 of sharp's shipped output. Quality search only — no timing here.
import fs from "node:fs";
import { execFileSync as x } from "node:child_process";
import { BIN as B, NODE, RAW, SCRATCH, REFS } from "./common.mjs";
const sh = (cmd, args) => x(cmd, args, { encoding: "utf8" }).trim();
const metric = (ref, png) => sh(B, ["metric", ref, png]).split(" ").map(Number);
const decode = (f) => (sh("node", [`${NODE}/decode.mjs`, f, f + ".png"]), f + ".png");
const shipped = {
  avif: '{"quality":50,"effort":3,"chromaSubsampling":"4:2:0"}',
  webp: '{"quality":75}',
  jpeg: '{"mozjpeg":true,"optimiseScans":false,"quality":75}',
};
const fmt = process.argv[2];
// encoder spec: "name|cmd|arg|...", with {q}, {out} and {ref} placeholders; "{bin}" is the rbench binary
const specs = process.argv.slice(3).map((s) => {
  const [name, ...t] = s.split("|");
  return { name, t };
});
const refs = process.env.REFS ? process.env.REFS.split(",") : REFS;
const results = [];
// MATCH=bp matches on butteraugli 3-norm (lower is better, ±1.5% relative); default SSIMULACRA2 ±0.5.
const byBp = process.env.MATCH === "bp";
const val = (m) => (byBp ? m.bp : m.ssim2);
const close = (m, t) => (byBp ? Math.abs(m.bp - t) <= 0.015 * t : Math.abs(m.ssim2 - t) <= 0.5);
const better = (m, t) => (byBp ? m.bp < t : m.ssim2 > t);
for (const r of refs) {
  const ref = `${SCRATCH}/refs/${r}.png`;
  const o = `${SCRATCH}/out/${fmt}_${r}`;
  const [bytes] = sh("node", [
    `${NODE}/enc.mjs`,
    ref,
    fmt,
    shipped[fmt],
    "1",
    `${o}_shipped_${process.env.TAG ?? "run"}.${fmt}`,
  ])
    .split(" ")
    .map(Number);
  const [s2, ba, bp] = metric(ref, `${o}_shipped_${process.env.TAG ?? "run"}.${fmt}.png`);
  const target = byBp ? bp : s2;
  const row = { ref: r, shipped: { bytes, ssim2: s2, ba, bp } };
  for (const { name, t } of specs) {
    let lo = 1,
      hi = 100,
      best = null,
      tries = 0;
    const run = (q) => {
      const out = `${o}_${name}_q${q}.${fmt}`;
      const args = t.map((a) =>
        a
          .replace("{bin}", B)
          .replace("{enc}", `${NODE}/enc.mjs`)
          .replace("{q}", q)
          .replace("{out}", out)
          .replace("{ref}", ref)
      );
      const bytes = +sh(args[0], args.slice(1)).split(" ")[0];
      const [s, ba, bp] = metric(ref, decode(out));
      return { q, bytes, ssim2: s, ba, bp };
    };
    // bisection on integer quality; ssimulacra2 rises with quality
    while (lo <= hi && tries < 9) {
      const q = Math.round((lo + hi) / 2);
      tries++;
      const m = run(q);
      if (!best || Math.abs(val(m) - target) < Math.abs(val(best) - target)) best = m;
      if (close(m, target)) break;
      if (better(m, target)) hi = q - 1;
      else lo = q + 1;
    }
    row[name] = { ...best, matched: close(best, target) };
    console.error(r, name, JSON.stringify(row[name]), "target", target.toFixed(2), bytes);
  }
  results.push(row);
}
fs.writeFileSync(
  `${RAW}/sweep_${fmt}_${process.env.TAG ?? "run"}.json`,
  JSON.stringify(results, null, 1)
);
