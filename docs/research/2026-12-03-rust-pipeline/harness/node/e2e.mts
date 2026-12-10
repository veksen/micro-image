// End-to-end comparison of the proxy's compress() on both engines.
// Run from apps/cache: npx vite-node ../../docs/research/2026-12-03-rust-pipeline/harness/node/e2e.mts
// Quality is SSIMULACRA2 against a neutral reference: full-resolution decode, then Lanczos3 on the
// raw pixels, at each output's own dimensions. CPU is best of 3, process user+sys.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { compress } from "../../../../../apps/cache/src/server";

sharp.concurrency(1);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BIN = `${ROOT}/harness/rbench/target/release/rbench`;
const cpu = () => {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1000;
};
const full = new Map<string, { data: Buffer; info: sharp.OutputInfo }>();
const ssim2 = async (name: string, out: Buffer) => {
  const { width, height } = await sharp(out).metadata();
  const f = full.get(name)!;
  const raw = { width: f.info.width, height: f.info.height, channels: f.info.channels };
  await sharp(f.data, { raw })
    .resize(width, height, { fit: "fill", kernel: "lanczos3" })
    .png({ compressionLevel: 1 })
    .toFile(`${ROOT}/scratch/out/e2e-ref.png`);
  await sharp(out).png({ compressionLevel: 1 }).toFile(`${ROOT}/scratch/out/e2e.png`);
  const args = ["metric", `${ROOT}/scratch/out/e2e-ref.png`, `${ROOT}/scratch/out/e2e.png`];
  return Number(execFileSync(BIN, args, { encoding: "utf8" }).split(" ")[0]);
};

console.log(
  "source | width | format | sharp: bytes, CPU ms, SSIMULACRA2 | rust: same | rust/sharp: bytes, CPU"
);
for (const name of ["neom", "hero", "portrait"]) {
  const src = fs.readFileSync(`${ROOT}/scratch/inputs/${name}.jpg`);
  full.set(name, await sharp(src, { ignoreIcc: true }).raw().toBuffer({ resolveWithObject: true }));
  // probe() reports the docs photo's embedded profile as a no-op
  const noOpProfile = name === "neom";
  for (const width of [400, 1200]) {
    for (const contentType of ["image/avif", "image/jpeg", "image/png"]) {
      const cells: string[] = [];
      const nums: number[][] = [];
      for (const engine of ["sharp", "rust"] as const) {
        let best = Infinity;
        let out = Buffer.alloc(0);
        for (let i = 0; i < 3; i++) {
          const c = cpu();
          out = await compress(src, { contentType, width, noOpProfile }, engine);
          best = Math.min(best, cpu() - c);
        }
        nums.push([out.length, best]);
        cells.push(
          `${out.length} B, ${best.toFixed(0)} ms, ${(await ssim2(name, out)).toFixed(1)}`
        );
      }
      const ratio = `${(nums[1]![0]! / nums[0]![0]!).toFixed(2)}x, ${(nums[1]![1]! / nums[0]![1]!).toFixed(2)}x`;
      console.log([name, width, contentType.slice(6), ...cells, ratio].join(" | "));
    }
  }
}
