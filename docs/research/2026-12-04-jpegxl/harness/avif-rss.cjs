// Peak RSS of one AVIF encode at the proxy's settings, in a fresh process, for comparison
// with cjxl's peak RSS. With "baseline" it loads the same reference and skips the encode, so
// the difference is the encode's own cost. Run from the repo root, under /usr/bin/time -l:
//   /usr/bin/time -l node docs/research/2026-12-04-jpegxl/harness/avif-rss.cjs <ref.png> [baseline]
const path = require("node:path");
const sharp = require(require.resolve("sharp", { paths: [path.resolve("apps/cache")] }));

sharp.concurrency(1);
sharp.cache(false);

(async () => {
  const { data, info } = await sharp(process.argv[2]).raw().toBuffer({ resolveWithObject: true });
  if (process.argv[3] === "baseline") return;
  await sharp(data, { raw: info })
    .avif({ quality: 50, effort: 3, chromaSubsampling: "4:2:0" })
    .toBuffer();
})();
