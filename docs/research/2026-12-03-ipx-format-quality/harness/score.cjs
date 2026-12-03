// SSIMULACRA2 of each ipx output against a lossless sharp resize of the source
// to the output's dimensions. Run from the repo root:
//   node docs/research/2026-12-03-ipx-format-quality/harness/score.cjs neom.jpg
// Needs ssimulacra2_rs on PATH (cargo install ssimulacra2_rs --version 0.5.2).
const { execFileSync } = require("node:child_process");
const { existsSync, mkdirSync } = require("node:fs");
const path = require("node:path");
const sharp = require(require.resolve("sharp", { paths: [path.resolve("apps/cache")] }));

const SRC = process.argv[2] ?? "neom.jpg";
const base = process.argv[3] ?? "http://127.0.0.1:3401";
const scratch = path.resolve(__dirname, "../scratch");
const out = path.join(scratch, "decoded");
mkdirSync(out, { recursive: true });

const accepts = {
  avif: "image/avif,image/webp,*/*",
  webp: "image/webp,*/*",
  jpeg: "image/jpeg,*/*",
};
const cases = [];
for (const width of [400, 1900]) {
  cases.push(["today q75", width, `width_${width},quality_75`, accepts.jpeg]);
  for (const [name, accept] of Object.entries(accepts)) {
    cases.push([
      `format_auto q75 -> ${name}`,
      width,
      `width_${width},format_auto,quality_75`,
      accept,
    ]);
    cases.push([`format_auto -> ${name}`, width, `width_${width},format_auto`, accept]);
  }
}

async function score(buffer, label) {
  const png = path.join(out, `${SRC}-${label.replace(/[^a-z0-9]/gi, "_")}.png`);
  const info = await sharp(buffer).png().toFile(png);
  const ref = path.join(out, `${SRC}-ref-${info.width}x${info.height}.png`);
  if (!existsSync(ref)) {
    await sharp(path.join(scratch, "img", SRC))
      .resize({ width: info.width, height: info.height })
      .png()
      .toFile(ref);
  }
  const s = execFileSync("ssimulacra2_rs", ["image", ref, png])
    .toString()
    .trim()
    .replace("Score: ", "");
  return { dims: `${info.width}x${info.height}`, score: Number(s).toFixed(2) };
}

(async () => {
  console.log("width\tdims\tcase\tcontent-type\tbytes\tssimulacra2");
  for (const [label, width, modifiers, accept] of cases) {
    const res = await fetch(`${base}/${modifiers}/${SRC}`, { headers: { accept } });
    const buffer = Buffer.from(await res.arrayBuffer());
    const { dims, score: s } = await score(buffer, `${width}-${label}`);
    console.log([width, dims, label, res.headers.get("content-type"), buffer.length, s].join("\t"));
  }
  console.log("\nwidth\tformat\tquality\tbytes\tssimulacra2");
  for (const width of [400, 1900]) {
    for (const format of ["avif", "webp"]) {
      for (const q of [50, 55, 60, 65, 70, 75, 80, 85]) {
        const res = await fetch(`${base}/width_${width},format_${format},quality_${q}/${SRC}`);
        const buffer = Buffer.from(await res.arrayBuffer());
        const { score: s } = await score(buffer, `sweep-${width}-${format}-${q}`);
        console.log([width, format, q, buffer.length, s].join("\t"));
      }
    }
  }
})();
