// Quality-matches JPEG XL to the proxy's AVIF and WebP from sweep.tsv. For every image x
// width it finds, by log-linear interpolation on each codec's Pareto frontier, the bytes and
// the CPU each codec needs to reach a target score, then prints ratios. Run from the repo root:
//
//   node docs/research/2026-12-04-jpegxl/harness/analyse.cjs docs/research/2026-12-04-jpegxl/raw/sweep.tsv
const { readFileSync } = require("node:fs");

const [header, ...lines] = readFileSync(process.argv[2], "utf8").trim().split("\n");
const cols = header.split("\t");
const rows = lines.map((l) => Object.fromEntries(l.split("\t").map((v, i) => [cols[i], v])));

const cases = new Map();
for (const r of rows) {
  const key = `${r.image}\t${r.width}`;
  if (!cases.has(key)) cases.set(key, []);
  cases.get(key).push({
    codec: r.codec,
    setting: r.setting,
    bytes: Number(r.bytes),
    s2: Number(r.ssimulacra2),
    // Negated so that higher is better for both metrics.
    nd: -Number(r.dssim),
    cpu: Number(r.cpu_ms),
  });
}

// Bytes and CPU to reach `target` on `metric`, or null when the sweep never reaches it.
function at(points, metric, target) {
  const sorted = [...points].sort((a, b) => a.bytes - b.bytes);
  const frontier = [];
  for (const p of sorted)
    if (!frontier.length || p[metric] > frontier.at(-1)[metric]) frontier.push(p);
  if (!frontier.length) return null;
  if (target < frontier[0][metric] || target > frontier.at(-1)[metric]) return null;
  if (target === frontier[0][metric]) return { bytes: frontier[0].bytes, cpu: frontier[0].cpu };
  for (let i = 1; i < frontier.length; i++) {
    const a = frontier[i - 1];
    const b = frontier[i];
    if (target <= b[metric]) {
      const x = (target - a[metric]) / (b[metric] - a[metric]);
      return {
        bytes: Math.exp(Math.log(a.bytes) + x * (Math.log(b.bytes) - Math.log(a.bytes))),
        cpu: a.cpu + x * (b.cpu - a.cpu),
      };
    }
  }
  return null;
}

const quantile = (xs, q) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  return s[lo] + (s[Math.ceil(pos)] - s[lo]) * (pos - lo);
};
const fmt = (x) => (Number.isFinite(x) ? `${x.toFixed(2)}x` : "n/a");

const codecs = ["webp", "jxl-e3", "jxl-e5", "jxl-e7"];
const q50 = (pts) => pts.find((p) => p.codec === "avif" && p.setting === "q50");
// Targets: the score the proxy's shipped AVIF (q50) reaches on that case, on each metric,
// and two fixed SSIMULACRA2 levels: 70 ("high quality") and 85 ("excellent quality"), as the
// cloudinary/ssimulacra2 README labels them.
const targets = [
  { name: "AVIF q50's SSIMULACRA2", metric: "s2", of: (pts) => q50(pts).s2 },
  { name: "AVIF q50's DSSIM", metric: "nd", of: (pts) => q50(pts).nd },
  { name: "SSIMULACRA2 70", metric: "s2", of: () => 70 },
  { name: "SSIMULACRA2 85", metric: "s2", of: () => 85 },
];

const perCase = [];
for (const [key, points] of cases) {
  const [image, width] = key.split("\t");
  for (const t of targets) {
    const target = t.of(points);
    const avif = at(
      points.filter((p) => p.codec === "avif"),
      t.metric,
      target
    );
    const row = { image, width: Number(width), target: t.name, avif };
    for (const c of codecs)
      row[c] = at(
        points.filter((p) => p.codec === c),
        t.metric,
        target
      );
    perCase.push(row);
  }
}

const ratio = (a, b, field) => (a && b ? a[field] / b[field] : NaN);

// Text, UI and flat graphics behave unlike photos, so the medians are also split by content.
const graphics = new Set([
  "flat-graphic-text",
  "saturated-gradient-graphic",
  "ui-dark",
  "ui-text-light",
]);
const groups = [
  ["all", () => true],
  ["photos", (c) => !graphics.has(c.image)],
  ["graphics", (c) => graphics.has(c.image)],
];

console.log("## Medians across image x width (below 1 favours the left codec)\n");
console.log("| target | codec | vs | cases | bytes, median | bytes, p10-p90 | CPU, median |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");
const split = [];
const pairs = [
  ["webp", "avif"],
  ["jxl-e3", "avif"],
  ["jxl-e5", "avif"],
  ["jxl-e7", "avif"],
  ["jxl-e3", "webp"],
  ["jxl-e7", "webp"],
];
for (const t of targets) {
  const sel = perCase.filter((c) => c.target === t.name);
  for (const [left, right] of pairs) {
    for (const [group, keep] of groups.slice(1)) {
      const g = sel.filter(keep);
      const br = g.map((c) => ratio(c[left], c[right], "bytes")).filter(Number.isFinite);
      const cr = g.map((c) => ratio(c[left], c[right], "cpu")).filter(Number.isFinite);
      split.push(
        `| ${t.name} | ${group} | ${left} | ${right} | ${br.length}/${g.length} | ${fmt(quantile(br, 0.5))} | ${fmt(quantile(cr, 0.5))} |`
      );
    }
    const br = sel.map((c) => ratio(c[left], c[right], "bytes")).filter(Number.isFinite);
    const cr = sel.map((c) => ratio(c[left], c[right], "cpu")).filter(Number.isFinite);
    const spread = `${fmt(quantile(br, 0.1))}-${fmt(quantile(br, 0.9))}`;
    console.log(
      `| ${t.name} | ${left} | ${right} | ${br.length}/${sel.length} | ${fmt(quantile(br, 0.5))} | ${spread} | ${fmt(quantile(cr, 0.5))} |`
    );
  }
}

console.log("\n## Medians by content (photos: 15 cases; text, UI and graphics: 12)\n");
console.log("| target | content | codec | vs | cases | bytes, median | CPU, median |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const line of split) console.log(line);

for (const t of [targets[0], targets[3]]) {
  console.log(`\n## Per image, at ${t.name} (bytes / AVIF's; KB = 1,024 B)\n`);
  console.log(
    "| image | width | AVIF KB | AVIF CPU ms | WebP | JXL e3 | JXL e5 | JXL e7 | JXL e3 CPU ms | JXL e7 CPU ms |"
  );
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const c of perCase.filter((r) => r.target === t.name)) {
    const kb = c.avif ? (c.avif.bytes / 1024).toFixed(1) : "n/a";
    const ms = (x) => (x ? x.cpu.toFixed(0) : "n/a");
    const r = codecs.map((k) => fmt(ratio(c[k], c.avif, "bytes")));
    console.log(
      `| ${c.image} | ${c.width} | ${kb} | ${ms(c.avif)} | ${r.join(" | ")} | ${ms(c["jxl-e3"])} | ${ms(c["jxl-e7"])} |`
    );
  }
}

console.log("\n## cjxl peak RSS (MB), median / max across every encode\n");
console.log("| width | e3 | e5 | e7 |");
console.log("| --- | --- | --- | --- |");
for (const w of [640, 1200, 1920]) {
  const cell = (e) => {
    const xs = rows
      .filter((r) => r.codec === e && Number(r.width) === w)
      .map((r) => Number(r.rss_mb));
    return `${quantile(xs, 0.5).toFixed(0)} / ${Math.max(...xs).toFixed(0)}`;
  };
  console.log(`| ${w} | ${cell("jxl-e3")} | ${cell("jxl-e5")} | ${cell("jxl-e7")} |`);
}
