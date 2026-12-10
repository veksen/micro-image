// node resize.mjs <in.jpg> <width> <runs> [out.png] — sharp decode + resize to raw, shipped resize options.
import fs from "node:fs";
import { sharp, best } from "./common.mjs";
const [inp, w, runs, out] = process.argv.slice(2);
const buf = fs.readFileSync(inp);
const r = await best(+runs, () =>
  sharp(buf, { ignoreIcc: true })
    .resize({ width: +w, height: 4096, fit: "inside", withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })
);
if (out) await sharp(r.out.data, { raw: r.out.info }).png({ compressionLevel: 1 }).toFile(out);
console.log(`${r.out.info.width}x${r.out.info.height}`, r.cpu.toFixed(1), r.wall.toFixed(1));
