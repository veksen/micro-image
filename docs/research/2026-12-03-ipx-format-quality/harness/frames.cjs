// Frame count and total duration of the GIF source and of what ipx serves for
// it, before and after the change, and for the two rejected alternatives.
// Run from the repo root with the base URL of one ipx server.
const path = require("node:path");
const sharp = require(require.resolve("sharp", { paths: [path.resolve("apps/cache")] }));

const base = process.argv[2] ?? "http://127.0.0.1:3401";
const rows = [
  ["source", null, null],
  ["today: width_400,quality_75", "width_400,quality_75", "image/avif,image/webp,*/*"],
  ["new: width_400", "width_400", "image/avif,image/webp,*/*"],
  ["rejected: width_400,format_auto", "width_400,format_auto", "image/avif,image/webp,*/*"],
  [
    "rejected: width_400,format_auto,animated",
    "width_400,format_auto,animated",
    "image/avif,image/webp,*/*",
  ],
];

(async () => {
  console.log("case\tcontent-type\tbytes\tframes\ttotal ms");
  for (const [label, modifiers, accept] of rows) {
    let input = path.resolve(__dirname, "../scratch/img/anim.gif");
    let type = "image/gif (file)";
    if (modifiers) {
      const res = await fetch(`${base}/${modifiers}/anim.gif`, { headers: { accept } });
      input = Buffer.from(await res.arrayBuffer());
      type = res.headers.get("content-type");
    }
    const meta = await sharp(input, { animated: true }).metadata();
    const bytes = Buffer.isBuffer(input) ? input.length : meta.size;
    const total = (meta.delay ?? []).reduce((a, b) => a + b, 0);
    console.log([label, type, bytes, meta.pages ?? 1, total].join("\t"));
  }
})();
