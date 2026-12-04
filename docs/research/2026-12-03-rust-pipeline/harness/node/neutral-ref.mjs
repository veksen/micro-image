// node neutral-ref.mjs <in.jpg> <width> <height> <out.png> — full-resolution decode, then
// Lanczos3 on raw pixels (no shrink-on-load): a reference neither pipeline reproduces exactly.
import { sharp } from "./common.mjs";
const [inp, w, h, out] = process.argv.slice(2);
const { data, info } = await sharp(inp, { ignoreIcc: true })
  .raw()
  .toBuffer({ resolveWithObject: true });
await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
  .resize(+w, +h, { fit: "fill", kernel: "lanczos3" })
  .png({ compressionLevel: 1 })
  .toFile(out);
