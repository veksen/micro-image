// node enc.mjs <ref.png> <avif|webp|jpeg|png> '<sharp opts json>' <runs> <out>
// Encodes the reference's raw pixels with sharp; prints "bytes cpu_ms wall_ms".
// Writes <out> and <out>.png (the output decoded by libvips, for scoring).
import fs from "node:fs";
import { sharp, best } from "./common.mjs";
const [ref, fmt, opts, runs, out] = process.argv.slice(2);
const { data, info } = await sharp(ref).raw().toBuffer({ resolveWithObject: true });
const raw = { width: info.width, height: info.height, channels: info.channels };
const r = await best(+runs, () => sharp(data, { raw })[fmt](JSON.parse(opts)).toBuffer());
fs.writeFileSync(out, r.out);
await sharp(r.out)
  .png({ compressionLevel: 1 })
  .toFile(out + ".png");
console.log(r.out.length, r.cpu.toFixed(1), r.wall.toFixed(1));
