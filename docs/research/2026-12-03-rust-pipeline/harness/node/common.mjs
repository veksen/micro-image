// Shared paths and timing helpers. Every script runs from any cwd; paths resolve from this file.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
/** This research folder: docs/research/2026-12-03-rust-pipeline */
export const ROOT = path.resolve(here, "../..");
export const REPO = path.resolve(ROOT, "../../..");
export const SCRATCH = `${ROOT}/scratch`;
export const RAW = `${ROOT}/raw`;
export const NODE = here;
/** Built by `cargo build --release` in harness/rbench. */
export const BIN = `${ROOT}/harness/rbench/target/release/rbench`;

// sharp as apps/cache resolves it, so the measured libvips is the shipped one.
export const require = createRequire(`${REPO}/apps/cache/package.json`);
export const sharp = require("sharp");
sharp.cache(false);
sharp.concurrency(1);

export function cpuMs() {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1000;
}

/** Runs `f` n times; returns the best CPU ms, best wall ms, and the last result. */
export async function best(n, f) {
  let bc = Infinity;
  let bw = Infinity;
  let last;
  for (let i = 0; i < n; i++) {
    const c0 = cpuMs();
    const w0 = performance.now();
    last = await f();
    bc = Math.min(bc, cpuMs() - c0);
    bw = Math.min(bw, performance.now() - w0);
  }
  return { cpu: bc, wall: bw, out: last };
}

/** Runs a command and returns its stdout split on whitespace. */
export const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" }).trim().split(/\s+/);
export const node = (script, args) => run("node", [`${NODE}/${script}`, ...args]);
export const rbench = (args) => run(BIN, args);
export const ref = (name) => `${SCRATCH}/refs/${name}.png`;
export const out = (name) => `${SCRATCH}/out/${name}`;
/** The 10 references every encoder comparison runs on. */
export const REFS = ["hero", "neom", "portrait", "fixture", "hero-p3"].flatMap((n) => [
  `${n}_400`,
  `${n}_1200`,
]);
