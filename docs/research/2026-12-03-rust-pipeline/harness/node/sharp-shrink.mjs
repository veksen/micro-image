// node sharp-shrink.mjs <in.jpg> <width> <fast|slow> <runs> <out.png>
// sharp's shipped resize with fastShrinkOnLoad on (default) or off; prints "WxH cpu wall".
import fs from "node:fs";
import { sharp, best } from "./common.mjs";
const [inp, w, mode, runs, out] = process.argv.slice(2);
const buf = fs.readFileSync(inp);
const r = await best(+runs, () =>
  sharp(buf, { ignoreIcc: true })
    .resize({
      width: +w,
      height: 4096,
      fit: "inside",
      withoutEnlargement: true,
      fastShrinkOnLoad: mode === "fast",
    })
    .raw()
    .toBuffer({ resolveWithObject: true })
);
await sharp(r.out.data, { raw: r.out.info }).png({ compressionLevel: 1 }).toFile(out);
console.log(`${r.out.info.width}x${r.out.info.height}`, r.cpu.toFixed(1), r.wall.toFixed(1));
