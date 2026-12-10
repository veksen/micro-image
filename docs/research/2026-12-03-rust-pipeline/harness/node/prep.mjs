// Builds the input set and the resized reference PNGs every encoder is fed.
import fs from "node:fs";
import { sharp, REPO, SCRATCH } from "./common.mjs";
const { photoJpeg } = await import(`${REPO}/apps/cache/benchmark/fixtures.ts`);
for (const d of ["inputs", "refs", "out"]) fs.mkdirSync(`${SCRATCH}/${d}`, { recursive: true });
const inp = (n) => `${SCRATCH}/inputs/${n}`;
fs.copyFileSync(`${REPO}/apps/docs/public/neom-bA32w6lebJg-unsplash.jpg`, inp("neom.jpg"));
fs.copyFileSync(`${REPO}/apps/example-vite/src/images/hero.jpg`, inp("hero.jpg"));
fs.copyFileSync(`${REPO}/apps/example-vite/src/images/portrait.jpg`, inp("portrait.jpg"));
fs.writeFileSync(inp("fixture.jpg"), await photoJpeg());
// non-sRGB: the hero converted to Display P3 with the profile embedded
await sharp(inp("hero.jpg")).withIccProfile("p3").jpeg({ quality: 92 }).toFile(inp("hero-p3.jpg"));
// alpha: the portrait with a radial alpha falloff
{
  const { data, info } = await sharp(inp("portrait.jpg"))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2));
      data[(y * w + x) * 4 + 3] = Math.max(0, Math.min(255, Math.round(255 * (1.3 - d))));
    }
  await sharp(data, { raw: info }).png().toFile(inp("portrait-alpha.png"));
}
for (const f of fs.readdirSync(`${SCRATCH}/inputs`).sort()) {
  const m = await sharp(inp(f)).metadata();
  console.log(
    f,
    m.width,
    m.height,
    m.format,
    m.chromaSubsampling ?? "",
    m.isProgressive ? "progressive" : "",
    m.icc ? "icc" : "",
    m.hasAlpha ? "alpha" : ""
  );
  for (const w of [400, 1200]) {
    const name = f.replace(/\.\w+$/, "");
    // The shipped resize (compress()): fit inside, no enlargement, to sRGB.
    await sharp(inp(f))
      .resize({ width: w, height: 4096, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 1 })
      .toFile(`${SCRATCH}/refs/${name}_${w}.png`);
  }
}
