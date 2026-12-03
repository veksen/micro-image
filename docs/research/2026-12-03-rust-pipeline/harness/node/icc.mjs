// node icc.mjs <in> <tag> — writes the untransformed pixels, the embedded profile, and sharp's sRGB conversion.
import fs from "node:fs";
import { sharp, best, out } from "./common.mjs";
const [inp, tag] = process.argv.slice(2);
const m = await sharp(inp).metadata();
fs.writeFileSync(out(`${tag}.icc`), m.icc);
await sharp(inp, { ignoreIcc: true })
  .png({ compressionLevel: 1 })
  .toFile(out(`${tag}_raw.png`));
const buf = fs.readFileSync(inp);
const full = await best(3, () => sharp(buf).raw().toBuffer());
const none = await best(3, () => sharp(buf, { ignoreIcc: true }).raw().toBuffer());
await sharp(inp)
  .png({ compressionLevel: 1 })
  .toFile(out(`${tag}_sharp.png`));
console.log(
  `sharp decode+icc ${full.cpu.toFixed(1)} ms, decode only ${none.cpu.toFixed(1)} ms, icc share ${(full.cpu - none.cpu).toFixed(1)} ms; profile ${m.icc.length} B`
);
