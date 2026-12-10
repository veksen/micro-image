# Which Rust crates can rebuild the proxy's image compression, and where are the gaps?

Every stage of `compress()` has a permissively licensed Rust crate. Stock, they lag sharp on AVIF,
PNG and large-JPEG decode (first table below). With the prototype's changes they stand like this:

- **Changes:** a fixed and extended ravif, zune-jpeg full decode, and zlib-rs for PNG.
- **JPEG and PNG:** match sharp on bytes, given the same pixels.
- **AVIF:** given identical pixels, the files are 22.8% bigger at matched SSIMULACRA2 and 13.8%
  bigger at matched butteraugli (medians). That gap is rav1e's.
  - libaom's still-image tools only pay on SSIMULACRA2.
  - The metric-neutral gap is rav1e's core, about 14%.
- **CPU on linux-x64, the deploy architecture:**
  - The Rust encoders use less CPU than sharp's `-Os` codecs: AVIF 0.67–0.8×, JPEG about 0.7×.
  - Against an `-O3` libaom, which the hand-off measured as 36% faster on x86, Rust AVIF would
    be at roughly parity to 1.25×. That is inferred, not measured.
  - Decoding a 20 MP JPEG costs 1.25–1.33×.
- **CPU on arm64:** Rust AVIF costs 1.3–1.4× sharp.
- **Pixel quality:** no claim either way. Each engine scores higher against a reference built with
  its own resize geometry (see "Fidelity references are not neutral").
- **Missing:** no permissive Rust crate has a usable lossy WebP encoder.

**Measured on.**

- **When:** 2026-12-03, commit `ca28f53`.
- **Machines:**
  - Apple M2 Max (arm64, 12 cores, macOS) for everything.
  - GitHub Actions `ubuntu-latest` runners for the linux-x64 rows: an Intel Xeon 6975P-C (4 vCPUs,
    AVX-512; `raw/linux-x64-gha/host.txt`) and an AMD EPYC 7763 (`raw/linux-x64-gha-run2/host.txt`).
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

## Where the prototype's time goes

Per-stage CPU of the prototype's own code (`rbench stages`, best of 3, `raw/stages.txt`) against
sharp. Sharp's decode column is its fused decode and resize:

| Request                 | Rust total | Decode, Rust / sharp | Encode, Rust / sharp | Resize + ICC |
| ----------------------- | ---------: | -------------------- | -------------------- | -----------: |
| docs photo → 1200w AVIF |     807 ms | 169 / 143 ms         | **625 / 243 ms**     |        12 ms |
| hero → 1200w AVIF       |     652 ms | 27 / 33 ms           | **625 / 251 ms**     |         0 ms |
| portrait → 1200w AVIF   |   1,105 ms | 19 / 12 ms           | **1,087 / 430 ms**   |         0 ms |
| docs photo → 1200w JPEG |     208 ms | 168 / 143 ms         | 27 / 38 ms           |        12 ms |
| hero → 1200w PNG        |     150 ms | 27 / 33 ms           | **123 / 62 ms**      |         0 ms |

AVIF encode is 77–98% of every Rust AVIF request.

### Inside the slow stages

The profiles come from macOS `sample` and count only busy samples. They are in
`raw/profile-*.txt`.

**AVIF encode, hero at 1200w:**

| Work                                     | rav1e via ravif 0.13 (q65) | libaom 3.14.1 via sharp (q50, effort 3) |
| ---------------------------------------- | -------------------------: | --------------------------------------: |
| Loop restoration                         |                  **22.6%** |                            none sampled |
| Loop-filter queue, deblock, CDEF         |                      13.7% |                                    2.8% |
| Entropy coding and rate estimation       |                      16.4% |                                   11.4% |
| Quantise and coefficient RD optimisation |                      12.3% |                                   37.0% |
| Intra prediction and mode decision       |                       8.3% |                                   11.3% |
| Transforms                               |                       8.0% |                                    8.8% |
| ML search pruning                        |                          — |                                    5.0% |

- **libaom does no loop restoration here.** Its all-intra speed features disable both
  loop-restoration filters from speed 5 up (`av1/encoder/speed_features.c:519-520`, v3.14.1).
  sharp's effort 3 runs libaom at speed 6.
- **rav1e does it because of ravif's settings.** ravif 0.13.0 turns loop restoration and CDEF on
  when `low_quality` is true, which it computes as `quantizer < quality_to_quantizer(55.)`.
  - The quantizer falls as quality rises, so `low_quality` is true above quality 55.
  - The adjacent comment says the filters are "hardly any help for hi-q images".
  - `high_quality` (`quantizer > quality_to_quantizer(80.)`) is true below quality 80, with the
    same inversion.
  - Both are in `src/av1encoder.rs`, `SpeedTweaks::from_my_preset`.
- **On arm64 these stages run plain-Rust fallbacks.** Loop restoration (`lrf::rust`) and intra
  prediction (`predict::rust`) have no NEON code. The forward transform does.

**JPEG decode, docs photo at 400w:**

| Work                                            | Share |
| ----------------------------------------------- | ----: |
| Progressive AC refinement (`refine_non_zeroes`) | 60.5% |
| First decode pass                               | 25.0% |
| Huffman                                         | 10.8% |
| IDCT, colour conversion and upsampling          |  1.6% |

The cost is entropy decoding, all of which happens before scaling.

**PNG encode, hero at 1200w:**

| Work                  | Share |
| --------------------- | ----: |
| DEFLATE (miniz_oxide) | 97.8% |
| Row filtering         |  1.5% |

For comparison, sharp's build ships zlib-ng 2.3.3.

### Experiment: ravif's loop-filter settings

ravif 0.13.0 was patched locally (`harness/ravif-0.13.0-experiment.patch`, switched by
`RAVIF_EXP`). Each variant was matched to shipped AVIF on SSIMULACRA2, at speed 8, 8-bit, across
all 10 references (`raw/ravif-lr-experiment.txt`).

| Variant                       | Bytes vs shipped, median | CPU vs unpatched, median | Butteraugli vs shipped, median |
| ----------------------------- | -----------------------: | -----------------------: | -----------------------------: |
| unpatched                     |                   +28.5% |                    1.00× |                          −7.4% |
| loop restoration off          |                   +27.3% |                    0.72× |                          −6.8% |
| loop restoration and CDEF off |                   +27.2% |                    0.68× |                          −4.2% |
| both conditions corrected     |                   +27.2% |    **0.65×** (0.61–0.68) |                          −3.3% |

Butteraugli is the 3-norm; lower is better.

- **Correcting the conditions cuts encode CPU by about a third.** Files at matched SSIMULACRA2
  come out about 1% smaller. Hero at 1200w falls from 651 ms to 411 ms, against libaom's 251 ms.
- **Control check:** with the switch unset, the patched build's output is byte-identical to stock
  ravif.
- **The byte gap to libaom stays at +27%,** so it is not caused by these settings.

**Profile of the corrected variant** (`raw/profile-rav1e-fixed.txt`):

| Work                               | Share |
| ---------------------------------- | ----: |
| Entropy coding and rate estimation | 29.1% |
| Quantise                           | 18.7% |
| Intra prediction (plain Rust)      | 15.2% |
| Transforms                         | 14.5% |
| Loop filters                       |  5.6% |

In time, against libaom's ~251 ms:

| Work                               |   rav1e | libaom |
| ---------------------------------- | ------: | -----: |
| Entropy coding and rate estimation | ~120 ms | ~28 ms |
| Intra prediction                   |  ~62 ms | ~28 ms |
| Transforms                         |  ~60 ms | ~22 ms |

The rav1e symbols in its rate-estimation path (`WriterCounter`, `symbol_with_update`) suggest it
counts bits by running the entropy coder, where libaom reads cost tables (`av1_cost_coeffs_txb`).
That is a reading of symbol names, not a verified design comparison.

### Experiment: rav1e settings ravif does not expose

These variants start from the corrected ravif (the vendored copy) at speed 8, with switches added
in a scratch copy. Each is matched to shipped AVIF on SSIMULACRA2 across all 10 references
(`raw/ravif-variants.txt`). All seven variants scored against identical shipped targets.

| Variant                 | Bytes vs shipped, median (range) | CPU vs corrected 4:4:4, median |
| ----------------------- | -------------------------------: | -----------------------------: |
| corrected, 4:4:4, 8-bit |         +27.2% (+14.0 to +66.9%) |                          1.00× |
| **4:2:0**               |     **+22.8%** (+15.0 to +40.2%) |                      **0.82×** |
| 10-bit                  |         +20.9% (+13.4 to +67.2%) |                          0.94× |
| **4:2:0, 10-bit**       |     **+21.2%** (+12.0 to +34.4%) |                      **0.76×** |
| PSNR tune               |                           +42.3% |                          0.99× |
| `tx_domain_rate`        |                           +53.2% |                          0.83× |
| `tx_domain_distortion`  |                           +27.2% |                          1.00× |

- **4:2:0 needs a ravif change.** ravif hardcodes 4:4:4, while rav1e itself accepts 4:2:0.
- **4:2:0 is a win in rav1e, unlike in libaom.** For rav1e it cuts bytes and CPU together. For
  libaom, 4:2:0 was 1–2% larger than 4:4:4 at matched quality.
- **Bigger partitions don't move bytes.** Allowing partitions up to 64×64 changed bytes by
  −0.4% to −1.2% at a fixed quality on one image, for up to 1.3× the CPU (a probe, not a matched
  sweep).
- **What's left is probably encoder search.** That remaining gap is about 21% in bytes. It is
  likely in what libaom spends its time on: coefficient RD optimisation, plus its still-image
  tuning. This is inferred from the profiles, not tested.

With 4:2:0 on, the remaining rav1e options that trade CPU for bytes don't pay
(`raw/ravif-intra-speed.txt`). Each is matched on SSIMULACRA2 against 4:2:0 at speed 8:

| Option                   | Bytes, median (range) |   CPU |
| ------------------------ | --------------------: | ----: |
| fine directional intra   | −0.9% (−4.8 to +2.0%) | 1.44× |
| complex prediction modes | −0.9% (−5.1 to −0.5%) | 1.82× |
| speed 7                  |                    0% | 1.00× |
| speed 6                  | −1.0% (−6.3 to +2.0%) | 1.46× |

The remaining ~21% gap to libaom is not reachable through rav1e's settings.

### Experiment: rav1e's chroma quantizer offset

rav1e derives the chroma quantizers from luma with a fixed log-domain offset. Its comment says
the offset was optimized for CIEDE2000+PSNR (`src/rate.rs:508-523`). A scratch copy shifted both
chroma quantizers (`harness/rav1e-0.8.1-experiment.patch`, switched by
`RAV1E_CHROMA_DELTA`). Each shift is matched on SSIMULACRA2 against 4:2:0 at speed 8
(`raw/rav1e-chroma-offset.txt`):

| Chroma shift (log2 steps) | Bytes vs no shift, median (range) | Butteraugli vs shipped |
| ------------------------- | --------------------------------: | ---------------------: |
| −0.5 (finer chroma)       |             +2.6% (−3.6 to +5.2%) |                  −2.6% |
| 0                         |                                0% |                  −4.9% |
| +0.25                     |             +2.5% (−3.6 to +5.4%) |                  −7.8% |
| +0.5                      |            +5.0% (−5.3 to +34.6%) |                  −8.0% |
| +1.0                      |           +11.7% (−4.4 to +72.4%) |                  −8.7% |

- **rav1e's offset is already the byte-optimal one for SSIMULACRA2.** Shifting it either way
  costs bytes.
- **What's left is rav1e's coefficient search.** The ~21% gap to libaom isn't in its settings or
  its chroma tuning. libaom spends 37% of its time there. Closing the gap means changing
  rav1e's encoder, not configuring it.
- **The switches in a scratch copy** of the vendored ravif (as of commit `e935e6a`, before the 4:2:0 option) are in
  `harness/ravif-vendored-experiment-switches.patch`: `RAVIF_420`, `RAVIF_TUNE`, `RAVIF_TXRATE`,
  `RAVIF_TXDIST`, `RAVIF_PART`, `RAVIF_FINEDIR` and `RAVIF_COMPLEX`.

### Experiment: rav1e's quantizer rounding biases

rav1e has no per-coefficient RD optimisation. It quantizes with fixed rounding offsets
(`src/quantize/mod.rs:231-266`), and its comments say they were derived from measured bit costs
"over several clips". libaom instead runs `av1_optimize_txb`, which takes 37% of its encode time
here.

The scratch rav1e scales those offsets (`RAV1E_BIAS_SCALE` for the coefficients,
`RAV1E_EOB_SCALE` for the end-of-block decision; same patch). Scaling breaks `quantize`'s
assumption that the coefficient at the end of block is nonzero: unpatched, it crashed with a
bus error. So the patch recomputes the end of block from the coefficients actually kept.
Results are matched on SSIMULACRA2 (`raw/rav1e-rounding-bias.txt`):

| Scale                   | Bytes vs unscaled, median (range) |
| ----------------------- | --------------------------------: |
| coefficient biases ×0.8 |             +1.9% (−5.9 to +5.2%) |
| coefficient biases ×0.9 |             +2.8% (−2.3 to +4.6%) |
| coefficient biases ×1.1 |             +2.0% (−3.6 to +2.5%) |
| end-of-block bias ×0.8  |             −0.8% (−3.7 to +2.9%) |
| end-of-block bias ×1.2  |             +1.8% (−2.3 to +2.1%) |

- **rav1e's fixed biases are near their best for these images.** No scale moves the median by
  more than about 3%, and most move it the wrong way.
- **Closing the ~21% gap needs real coefficient RD optimisation.** That means per-coefficient
  decisions against a rate model, as libaom's `optimize_txb` makes them. It is new encoder code,
  not a setting.

### Experiment: which libaom tools make the difference

sharp runs libaom with `tune=iq`. In libaom 3.14.1 that turns on still-image tools
(`av1/av1_cx_iface.c:1937-1976`):

- quantization matrices with levels chosen for SSIMULACRA2
- variance-boost delta-q
- chroma delta-q
- sharpness 7
- a QM-PSNR distortion metric
- adaptive CDEF

Its comments say the settings were tuned for SSIMULACRA2. That is the metric these comparisons
match on, so SSIMULACRA2 matching favours libaom, and the butteraugli-matched gap is the fairer
number.

Each tool was switched off in turn through `avifenc` (libavif 1.4.2, libaom 3.15.3, speed 6,
4:2:0, 8-bit, one thread; `harness/node/avifenc.sh`), matched on SSIMULACRA2
(`raw/libaom-iq-ablation.txt`):

| libaom configuration                    |                         Bytes vs `tune=iq`, median (range) |
| --------------------------------------- | ---------------------------------------------------------: |
| `tune=iq`                               |                        0% (+0.5% vs sharp's shipped files) |
| `tune=ssim` (all still-image tools off) |                                    +15.9% (−3.9 to +19.1%) |
| without quantization matrices           |                                    +13.8% (+5.9 to +38.7%) |
| without variance-boost delta-q          |                                    +10.1% (+2.3 to +13.2%) |
| without chroma delta-q                  |                                      +3.4% (−2.9 to +7.4%) |
| sharpness 0                             |                                                      +0.2% |
| **rav1e, the prototype's settings**     | **+22.2%** (+14.6 to +39.3%), and **+8.5%** vs `tune=ssim` |

- **About 14 of rav1e's 22 points are libaom's still-image tools.** Against libaom with those
  tools off, rav1e is 8.5% behind.
- **The tools overlap, so their shares don't add.** Quantization matrices are the largest single
  lever.
- **rav1e has none of them.** It writes "no qm" into every frame header (`src/header.rs:754`) and
  never sends delta-q. It does run segmentation-based adaptive quantization at speed 8
  (`SegmentationLevel::Complex`), which plays a similar role to variance boost.
- **Caveat:** some ablation rows matched only 5–6 of 10 images within ±0.5 on integer quality
  steps; the closest point was used.

#### Tightened: quantization matrices alone, on both metrics

The ablation above removes QM from a configuration that still scores with QM-PSNR. A plain encoder
like rav1e gaining QM is closer to "plain libaom + QM". Bytes are interpolated between the integer
qualities that bracket the exact target (`harness/node/interp.mjs`, `raw/interp/`). A control
showed `tune=iq` followed by `tune=ssim` gives byte-identical output to a bare `tune=ssim`.

| Configuration                           | Bytes vs sharp, SSIMULACRA2 match | Bytes vs sharp, butteraugli match |
| --------------------------------------- | --------------------------------: | --------------------------------: |
| libaom `tune=iq` (sharp's settings)     |                             +0.3% |                             +0.4% |
| libaom `tune=ssim` (plain)              |                            +13.9% |                             −0.0% |
| libaom plain + QM                       |                            +10.7% |                             −2.4% |
| libaom `tune=iq` without QM             |                            +12.6% |                                 — |
| libaom `tune=iq` without variance boost |                             +7.8% |                                 — |
| rav1e, the prototype's settings         |                            +24.2% |                            +13.8% |

- **libaom's still-image tools pay only on SSIMULACRA2.** On butteraugli, plain libaom equals
  `tune=iq`.
- **QM alone is worth about 3% (SSIMULACRA2) and 2.4% (butteraugli) to a plain encoder.** That is
  too little to justify writing QM into rav1e, so it was not built.
- **The metric-neutral gap is rav1e's encoder core, about 14%.** Closing it is rav1e development:
  search, coefficient RD and rate estimation, not a missing tool.

### Experiment: PNG with zlib-rs

The png crate compresses through flate2. Enabling flate2's `zlib-rs` feature swaps miniz_oxide for
zlib-rs, a Rust port of zlib-ng. sharp's build uses zlib-ng itself.

| PNG encoder                                            | Bytes vs sharp |        CPU vs sharp |
| ------------------------------------------------------ | -------------: | ------------------: |
| png crate on miniz_oxide (`Balanced`)                  | +0.4% to +2.6% |            1.6–2.3× |
| png crate on zlib-rs (`Balanced`, level 6), hero 1200w |          −0.2% | 0.83× (52 vs 63 ms) |
| harness PNG writer on zlib-rs, level 6, six references |          −0.2% |          0.79–0.95× |

The harness writer is `rbench pngz`; its results are in `raw/png-zlibrs.txt`.

### JPEG decode fidelity

The reference here is a full-resolution decode, then Lanczos3 on the raw pixels to an exact
width × height. Scores are SSIMULACRA2 of the decoded and resized pixels
(`raw/decode-fidelity.txt`). This reference shares the Rust engine's geometry (see "Fidelity
references are not neutral" below), so the scores compare decode paths against each other, not
against sharp:

| Decode path                               | Fidelity  | CPU, docs photo → 400w / hero → 1200w |
| ----------------------------------------- | --------- | ------------------------------------- |
| jpeg-decoder, DCT-scaled to the target    | 74.5–93.5 | 182 / 40 ms                           |
| jpeg-decoder, DCT-scaled to 2× the target | 91.3–95.6 | 190 / 76 ms                           |
| zune-jpeg full decode                     | 93.0–95.0 | 210 / 32 ms                           |
| sharp's own resize (shrink-on-load)       | 83.5–90.3 | 129 / 33 ms                           |

- **Decoding straight to the target size diverges.** It scored 9–20 points below the other decode
  paths on downscales, so the first prototype was encoding visibly different pixels.
- **The prototype now uses zune-jpeg full decode.** Its fidelity matches jpeg-decoder's full
  decode, and it has the lowest CPU on sources up to 4 MP. On the 20 MP docs photo it is about 10% slower than a 2×-target scaled
  decode.
- **The reference is biased towards libjpeg at full size.** Where no scaling happens, it is
  libjpeg's own decode, so scores there (portrait at 1200w: Rust 93.0 against sharp's 100)
  measure difference from libjpeg's chroma upsampling, not loss.

### End to end, after this round

Measured through `compress()`, best of 3 CPU (`raw/e2e-after-zune.txt`):

| Output        | Bytes, Rust/sharp | CPU, Rust/sharp |
| ------------- | ----------------- | --------------- |
| JPEG          | 0.99–1.02×        | 0.79–1.46×      |
| PNG           | 0.98–1.01×        | 0.81–1.45×      |
| AVIF at 1200w | 1.15–1.23×        | 1.30–1.39×      |
| AVIF at 400w  | 1.32–1.41×        | 1.28–1.53×      |

- **The quality column that was here is withdrawn.** Its reference shared the Rust engine's resize
  geometry, which flattered Rust (next section). For AVIF bytes at equal quality, use the
  identical-pixel sweeps above: +22.8% (SSIMULACRA2) and +13.8% (butteraugli).
- **The highest CPU ratios are on the 20 MP docs photo.** Most of that is its full-resolution
  decode.
- **Rust output can be 1 px taller than sharp's.** The docs photo at 400w comes out 400×300
  against 400×299. That is sharp's `fastShrinkOnLoad` default, which its docs say "can lead to a
  slight moiré pattern or round-down of an auto-scaled dimension". With the option off, sharp
  gives 400×300 too.

### Fidelity references are not neutral

Every "fidelity" score here compares pixels against a reference made by one particular resize.
That reference decides the winner (`raw/sharp-fastshrinkonload.txt`,
`raw/fidelity-own-geometry.txt`):

- **Geometry.**
  - **The fill reference matches Rust's geometry.** It resizes to an exact width × height, with
    a slightly different scale per axis, as the Rust engine does.
  - **sharp uses one uniform scale.** Against the fill reference its output is off by a fraction
    of a pixel. Hero at 1200w scores 88.9 against the fill reference but 100 against a
    uniform-scale reference, since that is the same operation.
- **Decoder.** Both references decode with libjpeg. Rust decodes with zune-jpeg, whose chroma
  upsampling differs, so Rust cannot reach 100 even without scaling (portrait at 1200w: 93.0).
- **sharp's `fastShrinkOnLoad`** does cost it fidelity on large downscales.
  - On the docs photo at 400w, sharp scores 83.5 with the option on and 90.5 with it off, both
    against the fill reference, at the same CPU (131–133 ms).
  - At the other sizes the option changes nothing measurable.
  - Turning it off is a sharp setting, not a reason to switch engines.

So these scores can rank decode paths within one engine. They cannot say which engine's pixels
are better.

### On linux-x64, the deploy architecture

`harness/run-host.sh` reruns the CPU measurements on any host. The
`.github/workflows/rust-research.yml` workflow runs it on a GitHub Actions x86 runner. Shared
runners are noisy, so only ratios within one run count.

Two runner CPUs came up across runs. Run 1 was an Intel Xeon 6975P-C with AVX-512
(`raw/linux-x64-gha/`). Run 2 was an AMD EPYC 7763, Zen 3 with AVX2 (`raw/linux-x64-gha-run2/`).

Through `compress()`, best of 3 CPU, run 1 (`raw/linux-x64-gha/e2e.txt`):

| Request                 | Rust/sharp CPU on x86 | Same on arm64 |
| ----------------------- | --------------------: | ------------: |
| hero → 1200w AVIF       |             **0.78×** |         1.31× |
| portrait → 1200w AVIF   |             **0.78×** |         1.34× |
| portrait → 400w AVIF    |             **0.73×** |         1.28× |
| docs photo → 1200w AVIF |                 0.98× |         1.39× |
| docs photo → 400w AVIF  |                 1.24× |         1.53× |
| hero → 1200w PNG        |                 0.79× |         0.88× |
| docs photo → 400w JPEG  |                 1.44× |         1.46× |

Per stage on x86 (`raw/linux-x64-gha/stages.txt`, `sharp-stages.txt`):

| Stage                                          |       Rust |      sharp | Rust/sharp |
| ---------------------------------------------- | ---------: | ---------: | ---------: |
| AVIF encode, 1200w                             | 374–382 ms | 456–479 ms |      ~0.8× |
| AVIF encode, 400w                              |      54 ms |      80 ms |     ~0.67× |
| JPEG encode, 1200w                             |      34 ms |      48 ms |      ~0.7× |
| Decode (Rust) / decode + resize (sharp), 20 MP |     246 ms | 185–197 ms |      ~1.3× |

- **Run 2 confirms it.** On the EPYC, Rust AVIF is 0.74–1.03× sharp's CPU everywhere except the
  20 MP photo at 400w (1.37×). JPEG and PNG land within 0.1–0.2× of run 1.
- **The x86 AVIF result is against sharp's `-Os` libaom.** The hand-off measured `-O3` as 36%
  faster on x86. Scaling sharp's encode by 0.64 puts Rust's 0.67–0.8× at roughly 1.05–1.25×.
  That is inferred, not measured.
- **The x86 AVIF result has two likely causes.** One is the `-Os` build. rav1e has x86 assembly for kernels that run
  plain Rust on arm64. Neither cause was isolated.
- **Output bytes match across architectures.** The Rust engine's output is byte-identical on
  arm64 and x86. sharp's AVIF differs slightly: 7,507 B on x86 against 7,530 B on arm64, for the
  docs photo at 400w.

**Large-JPEG decode on x86** (run 2, `raw/linux-x64-gha-run2/decode-fidelity.txt`):

| Source → target           | jpeg-decoder, scaled to 2× target | zune-jpeg, full | Fidelity (2× scaled / zune) |
| ------------------------- | --------------------------------: | --------------: | --------------------------- |
| docs photo (20 MP) → 400w |                            292 ms |          365 ms | 94.3 / 94.9                 |
| docs photo → 1200w        |                            322 ms |          363 ms | 92.7 / 92.9                 |
| hero (4.3 MP) → 400w      |                             40 ms |           54 ms | 91.3 / 94.8                 |
| hero → 1200w              |                             51 ms |           45 ms | 93.7 / 93.7                 |

- **Scaled decode would save 11–20% on 20 MP sources.** It costs at most 0.6 points there. On
  mid-size sources it either costs fidelity or loses on time.
- **It isn't used, because of threading.** jpeg-decoder decodes on extra threads for any image
  wider than 128 px, whatever its height (`src/decoder.rs:245-259`; the check reads the width
  twice). Its public API can't turn that off. That breaks the engine's one-core-per-request rule,
  which the proxy's transform limiter depends on.
- **The clean route is zune-jpeg's scaled decode, once it's released.**
- **A newer x86 target wouldn't help.** zune-jpeg already detects AVX2 at runtime for its IDCT
  (`src/idct/avx2.rs`). Only one upsampler path needs a compile-time flag
  (`src/upsampler.rs:204`). Both together are about 2% of decode time; the rest is scalar
  entropy decoding.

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
- **Installed on the measurement Mac:** `cmake` (unused; the libaom source build was denied) and
  `libavif` (its `avifenc`, with libaom 3.15.3, ran the libaom ablation), both from Homebrew.
- **CI cost:**
  - The Test job builds the Rust engine on every run: about 3.5 minutes, uncached.
  - `rust-research.yml` runs about 15 minutes on every push that touches this folder's harness.
- **Not run:**
  - an `-O3` libaom build (the download was denied), so the x86 comparison is against sharp's `-Os` codecs
  - rav1e at 4:2:0 (not expected to help, since libaom's own 4:2:0 is not smaller; inferred)
  - peak memory at 3 concurrent requests
  - GIF output
  - x86 numbers outside the GitHub Actions runner; stock-crate x86 numbers (the first table is arm64)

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

Stage timing, profiles, and the ravif experiment (not part of the sweeps above):

```sh
python3 $D/harness/sync-proto.py                   # copies apps/cache/native's pipeline into rbench
(cd $D/harness/rbench && cargo build --release)
(cd $D/harness/rbench && cargo build --release --features proto \
  --config 'patch.crates-io.ravif.path="../../../../../apps/cache/native/vendor/ravif"')
# the patch rewrites Cargo.lock's ravif entry: restore the lockfile afterwards (run-host.sh does)
$D/harness/rbench/target/release/rbench stages <input.jpg> image/avif 1200 3   # needs the proto build above
node $D/harness/node/neutral-ref.mjs <input.jpg> <w> <h> <ref.png>  # full decode + Lanczos3 reference
$D/harness/rbench/target/release/rbench jpeg <input.jpg> <width> <jdscaled|jdscaled2x|jdfull|zune> 3 <out.png>
$D/harness/rbench/target/release/rbench pngz <ref.png> <level> 5 <out.png>
sample <pid> 6 -file <out.txt>                     # macOS; on rbench or node enc.mjs running many runs
# ravif experiment: apply the patch to a copy of ravif-0.13.0, then build against it
cargo build --release --config 'patch.crates-io.ravif.path="<patched ravif>"'
RAVIF_EXP=fixed rbench ravif <ref.png> <quality> 8 8 <out.avif> 3
```

Those loops were not kept as scripts. Each tool prints `bytes cpu_ms wall_ms` (or
`cpu_ms wall_ms`).

## Feeds

- #103: the Rust compression prototype (`apps/cache/native`) built on these crates.
- kornelski/cavif-rs#115: the ravif `SpeedTweaks` inversion, reported upstream.
