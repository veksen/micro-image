# Which Rust crates can rebuild the proxy's image compression, and where are the gaps?

Every stage of `compress()` has a permissively licensed Rust crate. Today they match sharp only
for some stages:

- **Matches or beats sharp:** JPEG encode (mozjpeg-rs), blur (libblur) and ICC (moxcms).
- **Behind sharp:**
  - AVIF (ravif): 11–28% more bytes at the median for equal perceptual quality, and 2.1–3.7× the CPU.
  - JPEG decode of large sources (jpeg-decoder): 1.23–1.30× the CPU.
  - Lossless PNG: no DEFLATE level matches sharp on both bytes and CPU.
- **Missing:** no permissive Rust crate has a usable lossy WebP encoder.

A Rust pipeline works now. The cost is bytes on AVIF and a lossy-WebP gap.

**Measured on.**

- **When:** 2026-12-03, commit `ca28f53`.
- **Machine:** Apple M2 Max (arm64, 12 cores, macOS), not the linux-x64 deploy target.
- **Tools:** Node 24.22.3, sharp 0.35.3, libvips 8.18.3, libaom 3.14.1, mozjpeg `0826579`, libwebp 1.6.0, Rust 1.98.

## Results

| Stage                                       | Best candidate                                                | Bytes at matched quality                                                                               | CPU vs sharp                                                                                                           | Licence                         | Maturity                                             | Verdict                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| AVIF encode                                 | ravif 0.13 (rav1e 0.8.1), speed 6/8, 8-bit                    | SSIMULACRA2-matched **+14% to +68%, median +28%**; butteraugli-matched **+3% to +58%, median +11–13%** | **2.1–3.7×** at SSIMULACRA2 match                                                                                      | BSD                             | 6 y, 1 owner, no fuzz (audit)                        | **Behind**                                                                                       |
| WebP encode                                 | zenwebp 0.4.6                                                 | −4.1% median (−7.1% to +1.5%)                                                                          | 1.27× (1.14–1.36)                                                                                                      | **AGPL-3.0-only or commercial** | 11 months, imazen                                    | **Unusable** (licence)                                                                           |
|                                             | image-webp 0.2.5                                              | **2.2–2.6× the bytes** on 16-aligned crops                                                             | irrelevant                                                                                                             | MIT/Apache                      | 3 y, 1 owner, fuzzed (audit)                         | **Unusable.** Writes green last rows when height isn't a multiple of 16 (confirmed with `dwebp`) |
| JPEG encode                                 | mozjpeg-rs 0.9.2, `baseline_optimized` (the shipped settings) | +1.4% median (−5.5% to +2.4%)                                                                          | **0.73×** (0.46–0.77) against `-Os` mozjpeg                                                                            | BSD-3                           | first release 2025-12-29, imazen, no fuzz targets    | **Matches**                                                                                      |
| PNG encode (lossless)                       | png 0.18.1, adaptive filter, DEFLATE levels 1–6 plus presets  | ≤ +2% only at level 6 or `High`                                                                        | level 6: 1.6–2.4×; level 4: 0.65–0.95× at +2.7% to +4.9% bytes                                                         | MIT/Apache                      | 11 y, image-rs, fuzzed (audit)                       | **Behind on arm64**                                                                              |
| JPEG decode + resize, 5272px → 1200w / 400w | jpeg-decoder 0.3.2 `scale()` + fast_image_resize 6.2          | n/a                                                                                                    | **1.23× / 1.30×** (181 / 168 ms vs 147 / 130 ms)                                                                       | MIT/Apache                      | 10 y, image-rs, fuzzed; last release 2025-06 (audit) | **Behind on arm64** (scalar Rust vs NEON C)                                                      |
|                                             | zune-jpeg 0.5.15 (no scaled decode) + fast_image_resize       | n/a                                                                                                    | 1.42× / 1.51×                                                                                                          | MIT/Apache/Zlib                 | 4.5 y, 1 owner, fuzzed (audit)                       | **Behind on arm64**                                                                              |
| Blur                                        | libblur 0.24                                                  | n/a                                                                                                    | σ50 on 4096 px: stack blur **44 ms** vs sharp `integer` 1,095 ms, sharp `approximate` 873 ms; true Gaussian 0.39–0.48× | Apache/BSD                      | 2.5 y, 1 owner, fuzzed (audit)                       | **Beats**                                                                                        |
| ICC → sRGB                                  | moxcms 0.9.2                                                  | max 1 LSB from lcms, mean 0.057, Display P3                                                            | 5.9 ms vs ~25 ms of ICC cost inside sharp (2400×1797 px)                                                               | BSD/Apache                      | 21 months, 1 owner, fuzzed (audit)                   | **Matches** (one profile)                                                                        |
| GIF out                                     | gif 0.14 with NeuQuant, or quantette (audit)                  | not measured                                                                                           | not measured                                                                                                           | MIT/Apache                      | image-rs                                             | Every non-yanked `imagequant` is GPL-3                                                           |

Notes:

- **4:4:4 is not AVIF's cost.** libaom 4:4:4, matched to the shipped 4:2:0, is 1.2–2.2% smaller
  for 1.05–1.18× the CPU. The gap is rav1e's.
- **ravif's default depth is 10-bit** (`BitDepth::Auto`, `ravif-0.13.0/src/av1encoder.rs:253`).
  The numbers above force 8-bit. 10-bit at speed 8 brings the SSIMULACRA2 median to +22%.
- **Peak memory for one request** (macOS max RSS on the 5272px photo, process baseline
  subtracted):

  | Decode path                | Added memory |
  | -------------------------- | -----------: |
  | libvips                    |     68–79 MB |
  | zune-jpeg full decode      |   108–119 MB |
  | jpeg-decoder scaled decode |     45–54 MB |

## Checked and not checked

- **Method:**
  - **Same pixels on both sides:** sharp resizes each source once with the shipped `compress()`
    options, and both sides encode that PNG.
  - **CPU timing:** user+sys CPU time, best of 3–7 runs, one thread (`sharp.concurrency(1)`;
    Rust threads set to 1).
  - **Quality:** the `ssimulacra2` crate 0.5.1, matched within ±0.5. AVIF was also matched on
    butteraugli 0.9.3 3-norm, within ±1.5%. libvips decodes every output for scoring.
- **Inputs:** five sources at 400w and 1200w:
  - the docs photo
  - example-vite `hero` and `portrait`
  - the benchmark `photoJpeg` fixture
  - `hero` converted to Display P3
- **Host-independent:** bytes at matched quality, capability and licence.
- **arm64 only, x86 unmeasured:** every CPU ratio.
- **C build flags:** libvips itself is built `-O3` (sharp-libvips `build/posix.sh:395`), but its
  codecs are built `-Os` (`posix.sh:44`). `posix.sh` was read from the default branch.
- **Verified directly:**
  - crates.io licences for every crate in the table
  - the `zen*` crates' AGPL
  - mozjpeg-rs's first release and its lack of fuzz targets
  - jpeg-decoder's `scale()`
  - ravif's `Cs444` and its 10-bit default
- **From the subagent audit** (`raw/crate-audit.md`, file:line citations, labelled "audit"
  above):
  - fuzz status
  - zune-jpeg's unreleased scaled decode
  - moxcms LUT support
  - the GIF quantisers
- **Not run:**
  - an `-O3` libaom build (the download was denied)
  - rav1e at 4:2:0 (not expected to help, since libaom's own 4:2:0 is not smaller; inferred)
  - peak memory at 3 concurrent requests
  - GIF output
  - x86 numbers
  - what libaom's `AOM_TUNE_IQ` was tuned against

## Reproduce

From the repo root, after `npm ci`:

```sh
D=docs/research/2026-12-03-rust-pipeline
(cd $D/harness/rbench && cargo build --release)
node $D/harness/node/prep.mjs                      # inputs and resized references -> scratch/
cd $D/harness/node
# matched-quality sweeps -> raw/sweep_<format>_<tag>.json ({bin} = rbench, {enc} = enc.mjs)
TAG=ravif node sweep.mjs avif "ravif-s8-8b|{bin}|ravif|{ref}|{q}|8|8|{out}|1" "ravif-s6-8b|{bin}|ravif|{ref}|{q}|6|8|{out}|1"
TAG=sharp444 node sweep.mjs avif 'aom444|node|{enc}|{ref}|avif|{"quality":{q},"effort":3,"chromaSubsampling":"4:4:4"}|1|{out}'
MATCH=bp TAG=ravif_bp node sweep.mjs avif "ravif-s8-8b|{bin}|ravif|{ref}|{q}|8|8|{out}|1"
TAG=rust node sweep.mjs webp "zenwebp|{bin}|zenwebp|{ref}|{q}|{out}|1"
TAG=rust node sweep.mjs jpeg "mozjpegrs|{bin}|mozjpegrs|{ref}|{q}|{out}|1"
```

The CPU tables in `raw/timing_*.txt` came from one-off loops over these same per-tool commands:

- `node enc.mjs <ref> <format> '<sharp opts>' <runs> <out>` against
  `rbench <ravif|mozjpegrs|zenwebp|pngenc> …`
- `node resize.mjs` against `rbench jpeg`
- `node blur.mjs` against `rbench blur`
- `node icc.mjs` against `rbench icc`

Those loops were not kept as scripts. Each tool prints `bytes cpu_ms wall_ms` (or
`cpu_ms wall_ms`).

## Feeds

- #103: the Rust compression prototype (`apps/cache/native`) built on these crates.
