/**
 * Renders the benchmark trend from history.jsonl on the benchmark-history branch.
 *
 * Run with:
 *   npm run benchmark:history -w apps/cache
 *   npm run benchmark:history -w apps/cache -- --html
 *   npm run benchmark:history -w apps/cache -- --limit 40
 *   npm run benchmark:history -w apps/cache -- --file benchmark/history.jsonl
 */
import { spawnSync } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

const BRANCH = "benchmark-history";
const HTML_OUT = join(__dirname, "history.html");

const AS_HTML = process.argv.includes("--html");
const limitArg = process.argv.indexOf("--limit");
const LIMIT = limitArg > -1 ? Number(process.argv[limitArg + 1]) : 60;
const fileArg = process.argv.indexOf("--file");
const FILE = fileArg > -1 ? process.argv[fileArg + 1] : undefined;

interface ScenarioEntry {
  name: string;
  originBytes: number;
  servedBytes: number;
  retainedBytesPerEntry?: number;
  coldCpuMs?: number;
  coldCpuRatio?: number;
  samples?: {
    coldMs: number[];
    warmMs: number[];
    coldCpuMs: number[];
    warmCpuMs: number[];
  };
  savedPercent: number;
  passedThroughUnprocessed: boolean;
  originFetchesPerRequest: number;
  cacheControlOnHit: boolean;
  coldMs: number;
  warmMs: number;
  coldRatio?: number;
  warmRatio?: number;
}

interface Entry {
  /** 1 kept only the p50. 2 keeps raw samples, CPU and retained bytes. */
  schemaVersion?: number;
  capturedAt: string;
  machine?: { cpuModel?: string; cores?: number; ci?: boolean };
  herd?: { concurrency: number; cpuMs: number; singleCpuMs: number };
  commit?: string;
  branch?: string;
  platform: string;
  node: string;
  calibration?: { version: number; sharpMs: number; jsMs: number };
  unprocessedCount: number;
  noCacheControlCount: number;
  herdUpstreamFetches: number;
  scenarios: ScenarioEntry[];
}

const BLOCKS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

const COUNTS: Array<[string, (e: Entry) => number]> = [
  ["returned unprocessed", (e) => e.unprocessedCount],
  ["no Cache-Control on hit", (e) => e.noCacheControlCount],
  ["herd upstream fetches", (e) => e.herdUpstreamFetches],
  [
    "herd cpu multiple",
    (e) => (e.herd ? Math.round((e.herd.cpuMs / e.herd.singleCpuMs) * 10) / 10 : 0),
  ],
];

const COUNT_LABELS = COUNTS.map(([label]) => label);

/**
 * Scaled against the series' own min and max. A flat series renders flat rather
 * than as noise amplified to full height.
 */
function sparkline(values: number[]): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max - min < Number.EPSILON) return BLOCKS[0]!.repeat(values.length);
  return values
    .map((v) => {
      const index = Math.round(((v - min) / (max - min)) * (BLOCKS.length - 1));
      return BLOCKS[index]!;
    })
    .join("");
}

function pct(current: number, first: number): string {
  if (first === 0) return current === 0 ? "=" : "new";
  const change = (current - first) / first;
  if (Math.abs(change) < 0.001) return "=";
  return `${change > 0 ? "+" : ""}${(change * 100).toFixed(1)}%`;
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

function git(args: string[]) {
  return spawnSync("git", args, { cwd: __dirname, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}

/**
 * CI appends to the branch on every push to main, so fetch it first. A failed
 * fetch (offline) falls back to the last copy fetched.
 */
function readHistory(): string {
  if (FILE) return readFileSync(FILE, "utf8");

  const ref = `refs/remotes/origin/${BRANCH}`;
  const fetch = git(["fetch", "--quiet", "origin", `+refs/heads/${BRANCH}:${ref}`]);
  if (fetch.status !== 0) {
    console.error(`could not fetch ${BRANCH}; using the last copy fetched`);
  }
  const show = git(["show", `${ref}:history.jsonl`]);
  if (show.status !== 0) {
    console.error(`no history on ${ref}`);
    console.error(show.stderr.trim());
    process.exit(1);
  }
  return show.stdout;
}

function load(): Entry[] {
  const entries = readHistory()
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Entry);

  return entries.slice(-LIMIT);
}

function renderTerminal(entries: Entry[]) {
  const first = entries[0]!;
  const last = entries[entries.length - 1]!;

  console.log(`\nbenchmark history — ${entries.length} points`);
  console.log(
    `${first.capturedAt.slice(0, 10)} → ${last.capturedAt.slice(0, 10)}  ` +
      `(${last.platform}, node ${last.node})\n`
  );

  const names = last.scenarios.map((s) => s.name);
  // the behavioural-count labels are longer than most scenario names, so the
  // column has to accommodate both or the last block goes ragged
  const width = Math.max(...names.map((n) => n.length), ...COUNT_LABELS.map((l) => l.length), 8);

  // bytes served: the deterministic series, so it leads
  console.log("served bytes");
  console.log(
    `${"scenario".padEnd(width)}  ${"trend".padEnd(entries.length)}  ${"now".padStart(10)}  ${"vs first".padStart(9)}`
  );
  console.log("-".repeat(width + entries.length + 25));

  for (const name of names) {
    const series = entries
      .map((e) => e.scenarios.find((s) => s.name === name)?.servedBytes)
      .filter((v): v is number => v !== undefined);
    if (series.length === 0) continue;

    console.log(
      `${name.padEnd(width)}  ${sparkline(series).padEnd(entries.length)}  ` +
        `${kb(series[series.length - 1]!).padStart(10)}  ${pct(series[series.length - 1]!, series[0]!).padStart(9)}`
    );
  }

  // calibrated cold time: comparable across machines, unlike raw ms
  const hasRatios = entries.some((e) => e.scenarios.some((s) => s.coldRatio !== undefined));
  if (hasRatios) {
    console.log("\ncold time, calibrated (1.00 = one reference sharp resize)");
    console.log(
      `${"scenario".padEnd(width)}  ${"trend".padEnd(entries.length)}  ${"now".padStart(10)}  ${"vs first".padStart(9)}`
    );
    console.log("-".repeat(width + entries.length + 25));

    for (const name of names) {
      const series = entries
        .map((e) => e.scenarios.find((s) => s.name === name)?.coldRatio)
        .filter((v): v is number => v !== undefined);
      if (series.length === 0) continue;

      console.log(
        `${name.padEnd(width)}  ${sparkline(series).padEnd(entries.length)}  ` +
          `${series[series.length - 1]!.toFixed(2).padStart(10)}  ${pct(series[series.length - 1]!, series[0]!).padStart(9)}`
      );
    }
  }

  // cpu time: less sensitive to scheduling noise than wall clock, and the
  // metric that exposes work done in parallel across cores
  const hasCpu = entries.some((e) => e.scenarios.some((s) => s.coldCpuRatio !== undefined));
  if (hasCpu) {
    console.log("\ncold cpu time, calibrated");
    console.log(
      `${"scenario".padEnd(width)}  ${"trend".padEnd(entries.length)}  ${"now".padStart(10)}  ${"vs first".padStart(9)}`
    );
    console.log("-".repeat(width + entries.length + 25));

    for (const name of names) {
      const series = entries
        .map((e) => e.scenarios.find((s) => s.name === name)?.coldCpuRatio)
        .filter((v): v is number => v !== undefined);
      if (series.length === 0) continue;

      console.log(
        `${name.padEnd(width)}  ${sparkline(series).padEnd(entries.length)}  ` +
          `${series[series.length - 1]!.toFixed(2).padStart(10)}  ${pct(series[series.length - 1]!, series[0]!).padStart(9)}`
      );
    }
  }

  // retained memory: exact, and the only metric that describes the unbounded
  // cache. Process RSS and heap deltas are swamped by GC timing.
  const hasRetained = entries.some((e) =>
    e.scenarios.some((s) => s.retainedBytesPerEntry !== undefined)
  );
  if (hasRetained) {
    console.log("\nmemory retained per cached variant");
    console.log(
      `${"scenario".padEnd(width)}  ${"trend".padEnd(entries.length)}  ${"now".padStart(10)}  ${"vs first".padStart(9)}`
    );
    console.log("-".repeat(width + entries.length + 25));

    for (const name of names) {
      const series = entries
        .map((e) => e.scenarios.find((s) => s.name === name)?.retainedBytesPerEntry)
        .filter((v): v is number => v !== undefined);
      if (series.length === 0) continue;

      console.log(
        `${name.padEnd(width)}  ${sparkline(series).padEnd(entries.length)}  ` +
          `${kb(series[series.length - 1]!).padStart(10)}  ${pct(series[series.length - 1]!, series[0]!).padStart(9)}`
      );
    }
  }

  // behavioural counts: exact, and each one is a bug still open
  console.log("\nbehavioural counts");
  console.log(
    `${"metric".padEnd(width)}  ${"trend".padEnd(entries.length)}  ${"now".padStart(10)}  ${"vs first".padStart(9)}`
  );
  console.log("-".repeat(width + entries.length + 25));

  for (const [label, pick] of COUNTS) {
    const series = entries.map(pick);
    const first = series[0]!;
    const now = series[series.length - 1]!;
    const change = first === now ? "=" : `${first} → ${now}`;
    console.log(
      `${label.padEnd(width)}  ${sparkline(series).padEnd(entries.length)}  ` +
        `${String(now).padStart(10)}  ${change.padStart(9)}`
    );
  }

  const legacy = entries.filter((e) => (e.schemaVersion ?? 1) < 2).length;
  if (legacy > 0) {
    console.log(
      `\n${legacy} of ${entries.length} points predate schema 2 and kept only the p50. ` +
        `They cannot be re-summarised by a different method; re-run those commits to backfill.`
    );
  }

  const drift = calibrationDrift(entries);
  if (drift) console.log(`\n${drift}`);
  console.log();
}

/** Warns when the runners themselves changed speed a lot. */
function calibrationDrift(entries: Entry[]): string | undefined {
  const values = entries
    .map((e) => e.calibration?.sharpMs)
    .filter((v): v is number => v !== undefined);
  if (values.length < 2) return undefined;

  const min = Math.min(...values);
  const max = Math.max(...values);
  return (
    `calibration ranged ${min.toFixed(1)}–${max.toFixed(1)}ms across these runs ` +
    `(${(max / min).toFixed(1)}x). Ratios absorb this; raw ms do not.`
  );
}

function renderHtml(entries: Entry[]) {
  const names = entries[entries.length - 1]!.scenarios.map((s) => s.name);

  const chart = (title: string, series: Array<{ label: string; values: number[] }>) => {
    const w = 720;
    const h = 220;
    const pad = 34;
    const all = series.flatMap((s) => s.values);
    const min = Math.min(...all, 0);
    const max = Math.max(...all);
    const span = max - min || 1;
    const x = (i: number, n: number) => pad + (i / Math.max(1, n - 1)) * (w - pad * 2);
    const y = (v: number) => h - pad - ((v - min) / span) * (h - pad * 2);
    const colors = [
      "#2563eb",
      "#dc2626",
      "#059669",
      "#d97706",
      "#7c3aed",
      "#0891b2",
      "#be185d",
      "#4b5563",
    ];

    const paths = series
      .map((s, index) => {
        const d = s.values
          .map(
            (v, i) => `${i === 0 ? "M" : "L"}${x(i, s.values.length).toFixed(1)},${y(v).toFixed(1)}`
          )
          .join(" ");
        return `<path d="${d}" fill="none" stroke="${colors[index % colors.length]}" stroke-width="2"/>`;
      })
      .join("");

    const legend = series
      .map(
        (s, index) =>
          `<span class="key"><i style="background:${colors[index % colors.length]}"></i>${s.label}</span>`
      )
      .join("");

    return `<section><h2>${title}</h2><svg viewBox="0 0 ${w} ${h}" role="img">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="currentColor" opacity=".25"/>
      <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${h - pad}" stroke="currentColor" opacity=".25"/>
      <text x="${pad}" y="${pad - 12}" font-size="11" fill="currentColor" opacity=".6">${max.toFixed(max > 100 ? 0 : 2)}</text>
      <text x="${pad}" y="${h - pad + 16}" font-size="11" fill="currentColor" opacity=".6">${min.toFixed(min > 100 ? 0 : 2)}</text>
      ${paths}</svg><div class="legend">${legend}</div></section>`;
  };

  const bytesSeries = names.map((name) => ({
    label: name,
    values: entries.map((e) => (e.scenarios.find((s) => s.name === name)?.servedBytes ?? 0) / 1024),
  }));
  const ratioSeries = names.map((name) => ({
    label: name,
    values: entries.map((e) => e.scenarios.find((s) => s.name === name)?.coldRatio ?? 0),
  }));
  const countSeries = [
    { label: "returned unprocessed", values: entries.map((e) => e.unprocessedCount) },
    { label: "no Cache-Control on hit", values: entries.map((e) => e.noCacheControlCount) },
    { label: "herd upstream fetches", values: entries.map((e) => e.herdUpstreamFetches) },
  ];

  const html = `<!doctype html><meta charset="utf-8"><title>micro-image benchmark history</title>
<style>
:root{color-scheme:light dark}
body{font:14px/1.5 ui-sans-serif,system-ui,sans-serif;margin:2rem auto;max-width:800px;padding:0 1rem}
h1{font-size:1.4rem;margin-bottom:.25rem}
h2{font-size:1rem;margin:2rem 0 .5rem}
.meta{opacity:.7;margin-bottom:1rem}
svg{width:100%;height:auto;border:1px solid color-mix(in srgb,currentColor 15%,transparent);border-radius:6px}
.legend{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.5rem;font-size:12px}
.key{display:flex;align-items:center;gap:.35rem}
.key i{width:10px;height:10px;border-radius:2px;display:inline-block}
footer{margin-top:2rem;opacity:.7;font-size:12px}
</style>
<h1>micro-image benchmark history</h1>
<div class="meta">${entries.length} points, ${entries[0]!.capturedAt.slice(0, 10)} to ${entries[entries.length - 1]!.capturedAt.slice(0, 10)}</div>
${chart("Served bytes (kB) — deterministic", bytesSeries)}
${chart("Cold time, calibrated (1.00 = one reference sharp resize)", ratioSeries)}
${chart("Behavioural counts — each is an open bug", countSeries)}
<footer>Generated from history.jsonl on the benchmark-history branch. Byte counts and behavioural counts reproduce; raw wall-clock does not, which is why cold time is shown as a ratio against a fixed calibration workload.</footer>`;

  writeFileSync(HTML_OUT, html);
  console.log(`wrote ${HTML_OUT}`);
}

const entries = load();
if (AS_HTML) {
  renderHtml(entries);
} else {
  renderTerminal(entries);
}
