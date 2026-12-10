// node neutral-ref-uniform.mjs <in.jpg> <width> <out.png> — full-resolution decode, then Lanczos3 on raw
// pixels with sharp's own geometry (fit inside, one scale for both axes): the reference for sharp's output.
import { sharp } from "./common.mjs";
const [inp, w, out] = process.argv.slice(2);
const { data, info } = await sharp(inp, { ignoreIcc: true })
  .raw()
  .toBuffer({ resolveWithObject: true });
await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
  .resize({ width: +w, height: 4096, fit: "inside", withoutEnlargement: true, kernel: "lanczos3" })
  .png({ compressionLevel: 1 })
  .toFile(out);
