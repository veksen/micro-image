// node blur.mjs <in.png> <sigma> <runs> <out.png> — sharp's shipped blur on raw pixels.
import { sharp, best } from "./common.mjs";
const [inp, sigma, runs, out, precision] = process.argv.slice(2);
const { data, info } = await sharp(inp).raw().toBuffer({ resolveWithObject: true });
const raw = { width: info.width, height: info.height, channels: info.channels };
const r = await best(+runs, () =>
  sharp(data, { raw })
    .blur(precision ? { sigma: +sigma, precision } : +sigma)
    .raw()
    .toBuffer()
);
await sharp(r.out, { raw }).png({ compressionLevel: 1 }).toFile(out);
console.log(r.cpu.toFixed(1), r.wall.toFixed(1));
