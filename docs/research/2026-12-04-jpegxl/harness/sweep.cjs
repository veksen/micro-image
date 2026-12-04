// Encodes every source at three widths as AVIF (the proxy's own sharp settings) and as
// JPEG XL (reference cjxl), decodes both, and scores each against the same lossless
// reference with SSIMULACRA2. Both codecs start from the same reference PNG, so only the
// codec differs. Run from the repo root:
//
//   node docs/research/2026-12-04-jpegxl/harness/sweep.cjs <corpus-dir> > docs/research/2026-12-04-jpegxl/raw/sweep.tsv
//
// Needs cjxl/djxl (libjxl 0.13.0), ssimulacra2_rs 0.5.2 and dssim 3.5.1 on PATH. DSSIM is the
// check from outside the JPEG XL family: cjxl's distance targets butteraugli, and SSIMULACRA2
// comes from the same group, so a JXL win on SSIMULACRA2 alone could be the metric's bias. CPU is user+sys of
// one single-threaded encode: sharp.concurrency(1) for AVIF, --num_threads=0 for cjxl.
const { execFileSync, spawnSync } = require("node:child_process");
const { existsSync, mkdirSync, readdirSync, statSync } = require("node:fs");
const path = require("node:path");
const sharp = require(require.resolve("sharp", { paths: [path.resolve("apps/cache")] }));

sharp.concurrency(1);
sharp.cache(false);

const corpus = process.argv[2];
const only = process.env.IMAGES ? process.env.IMAGES.split(",") : null;
const scratch = path.resolve(__dirname, "../scratch");
mkdirSync(path.join(scratch, "ref"), { recursive: true });
mkdirSync(path.join(scratch, "enc"), { recursive: true });

const widths = [640, 1200, 1920];
// The proxy's defaults are quality 50, effort 3, 4:2:0 (apps/cache/src/server.ts).
const avifQualities = [30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90];
// The proxy's WebP is sharp's webp({ quality }) at its default effort 4.
const webpQualities = [40, 50, 60, 70, 75, 80, 85, 90, 95];
const jxlDistances = (process.env.JXL_DISTANCES ?? "0.5,0.75,1,1.25,1.5,2,2.5,3,3.5,4,5,6")
  .split(",")
  .map(Number);
const jxlEfforts = [3, 5, 7];
// A supplemental pass appends to an existing TSV: CODECS=webp,jxl NO_HEADER=1.
const codecs = (process.env.CODECS ?? "avif,jxl").split(",");

function ssimulacra2(ref, decoded) {
  const out = execFileSync("ssimulacra2_rs", ["image", ref, decoded]).toString();
  return Number(out.trim().replace("Score: ", ""));
}

// Lower is better; 0 is identical.
function dssim(ref, decoded) {
  return Number(execFileSync("dssim", [ref, decoded]).toString().split("\t")[0]);
}

// macOS /usr/bin/time -l prints user/sys seconds and peak RSS in bytes.
function timed(cmd, args) {
  const r = spawnSync("/usr/bin/time", ["-l", cmd, ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr}`);
  const m = r.stderr.match(/([\d.]+) real\s+([\d.]+) user\s+([\d.]+) sys/);
  const rss = r.stderr.match(/(\d+)\s+maximum resident set size/);
  return { cpuMs: (Number(m[2]) + Number(m[3])) * 1000, rssMb: Number(rss[1]) / 1048576 };
}

async function main() {
  const sources = readdirSync(corpus).filter(
    (f) => /\.(jpe?g|png)$/i.test(f) && (!only || only.includes(f))
  );
  if (!process.env.NO_HEADER) {
    console.log("image\twidth\tcodec\tsetting\tbytes\tssimulacra2\tdssim\tcpu_ms\trss_mb");
  }
  for (const file of sources) {
    const name = file.replace(/\.[^.]+$/, "");
    const meta = await sharp(path.join(corpus, file)).metadata();
    for (const width of widths.filter((w) => w <= meta.width)) {
      const ref = path.join(scratch, "ref", `${name}-${width}.png`);
      if (!existsSync(ref)) {
        await sharp(path.join(corpus, file))
          .resize({ width })
          .toColourspace("srgb")
          .removeAlpha()
          .png({ compressionLevel: 1 })
          .toFile(ref);
      }
      const refPixels = await sharp(ref).raw().toBuffer({ resolveWithObject: true });

      for (const q of codecs.includes("avif") ? avifQualities : []) {
        const before = process.cpuUsage();
        const buf = await sharp(refPixels.data, { raw: refPixels.info })
          .avif({ quality: q, effort: 3, chromaSubsampling: "4:2:0" })
          .toBuffer();
        const used = process.cpuUsage(before);
        const dec = path.join(scratch, "enc", `${name}-${width}-avif-q${q}.png`);
        await sharp(buf).png({ compressionLevel: 1 }).toFile(dec);
        const s = ssimulacra2(ref, dec);
        const cpu = ((used.user + used.system) / 1000).toFixed(0);
        const d = dssim(ref, dec).toFixed(6);
        console.log(
          [name, width, "avif", `q${q}`, buf.length, s.toFixed(2), d, cpu, ""].join("\t")
        );
      }

      for (const q of codecs.includes("webp") ? webpQualities : []) {
        const before = process.cpuUsage();
        const buf = await sharp(refPixels.data, { raw: refPixels.info })
          .webp({ quality: q })
          .toBuffer();
        const used = process.cpuUsage(before);
        const dec = path.join(scratch, "enc", `${name}-${width}-webp-q${q}.png`);
        await sharp(buf).png({ compressionLevel: 1 }).toFile(dec);
        const s = ssimulacra2(ref, dec);
        const cpu = ((used.user + used.system) / 1000).toFixed(0);
        const d = dssim(ref, dec).toFixed(6);
        console.log(
          [name, width, "webp", `q${q}`, buf.length, s.toFixed(2), d, cpu, ""].join("\t")
        );
      }

      for (const e of codecs.includes("jxl") ? jxlEfforts : []) {
        for (const d of jxlDistances) {
          const jxl = path.join(scratch, "enc", `${name}-${width}-jxl-e${e}-d${d}.jxl`);
          const t = timed("cjxl", [
            ref,
            jxl,
            "-d",
            String(d),
            "-e",
            String(e),
            "--num_threads=0",
            "--quiet",
          ]);
          const dec = jxl.replace(/\.jxl$/, ".png");
          execFileSync("djxl", [jxl, dec, "--quiet"]);
          const s = ssimulacra2(ref, dec);
          const ds = dssim(ref, dec).toFixed(6);
          const row = [name, width, `jxl-e${e}`, `d${d}`, statSync(jxl).size, s.toFixed(2), ds];
          console.log([...row, t.cpuMs.toFixed(0), t.rssMb.toFixed(1)].join("\t"));
        }
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
