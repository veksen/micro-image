# Should the proxy serve JPEG XL now that Chrome and Firefox decode it?

Not as a replacement for AVIF. At the quality the proxy ships, reference `cjxl` needs 1.06× the bytes of the proxy's AVIF on photos (median, efforts 5 and 7) and 1.44–1.48× on text, UI and graphics. It also costs 1–2.5× the CPU, and every browser that decodes JXL also decodes AVIF. The open question is effort 3: 1.15× AVIF's bytes on photos for 0.13× its CPU. That is unmeasured on a shippable encoder, because the prebuilt sharp still cannot encode JXL. The browser premise behind ADR 0009's refusal is gone. Chrome 155 and Firefox 158 decode JXL by default and send `image/jxl` in `Accept`.

**Measured on.** 2026-12-04, commit `52f84f6`, Apple M2 Max (12 cores), macOS 26.5.1, Node 24.22.3. AVIF and WebP come from sharp 0.35.3 / libvips 8.18.3 / aom 3.14.1, the versions the lockfile resolves. JPEG XL comes from libjxl 0.13.0 `cjxl`/`djxl` (Homebrew bottle). Metrics are `ssimulacra2_rs` 0.5.2 and `dssim` 3.5.1. The browser check used Chrome 158.0.8127.108.

## Results

### Browsers

| engine                  | decodes JXL by default | `image/jxl` in image `Accept` | how it was established                                                                                                                                                |
| ----------------------- | ---------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome / Android Chrome | 155 (2026-10-06)       | yes, first in the header      | caniuse "y" from 155. Header and decode observed on Chrome 158. The version and date come from the subagent (`features.cc` at the 155 tag, chromiumdash).             |
| Firefox                 | 158 (2026-10-13)       | yes, after `image/avif`       | caniuse "y" from 158. `image.jxl.enabled: true` was read here at `FIREFOX_158_0_RELEASE`. The header is subagent-reported (`nsHttpHandler.cpp`).                      |
| Safari                  | 17.0, partial          | yes                           | caniuse "a" (still images only, no progressive). The header is subagent-reported, read from WebKit `main` (`CachedResourceRequest.cpp`), not from a Safari 17 branch. |
| Edge, Samsung Internet  | no                     | unknown                       | caniuse "n". The subagent found no Microsoft source either way.                                                                                                       |

caniuse `jpegxl` (data of 2026-12-04) is 62.53% full and 15% partial, against 96.37% for AVIF. Safari's partial means still images only, with no animation and no progressive decoding. Every engine on the JXL list is also on the AVIF list.

Chrome 158, observed against a local server, sends this for both an `<img>` with a `.jxl` extension and one without:

```
image/jxl,image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8
```

It decoded both images (`naturalWidth` 640). `negotiateFormat` (`apps/cache/src/server.ts`) only ranks `avif` and `webp`, so these clients still get AVIF today.

### Bytes and CPU at equal quality

Both codecs encode the same lossless reference PNG (a sharp resize of the source to 640, 1200 and 1920 px wide). Each codec's bytes at a target score come from log-linear interpolation on its Pareto frontier. AVIF uses the proxy's settings: effort 3, 4:2:0, swept q30–90. WebP uses sharp's `webp({ quality })`, swept q40–95. JPEG XL uses `cjxl -d 0.5…10` at efforts 3, 5 and 7, where 7 is libjxl's default. Medians across image × width, with ratios below 1 favouring the codec on the left:

The two content types behave differently, so the medians are split. Photos are dirt, foliage, ice, neom, skin and lowlight (15 cases). Graphics are flat-graphic-text, saturated-gradient, ui-dark and ui-text-light (12 cases).

| target                 | content  | JXL e3 / AVIF | JXL e5 / AVIF | JXL e7 / AVIF | WebP / AVIF | JXL e3 / WebP |
| ---------------------- | -------- | ------------- | ------------- | ------------- | ----------- | ------------- |
| AVIF q50's SSIMULACRA2 | photos   | 1.15×         | 1.06×         | 1.06×         | 1.41×       | 0.81×         |
| AVIF q50's SSIMULACRA2 | graphics | 1.82×         | 1.48×         | 1.44×         | 1.46×       | 1.31×         |
| AVIF q50's DSSIM       | photos   | 1.19×         | 1.08×         | 1.07×         | 1.39×       | 0.83×         |
| AVIF q50's DSSIM       | graphics | 1.95×         | 1.52×         | 1.49×         | 1.60×       | 1.29×         |
| SSIMULACRA2 85         | photos   | 0.96×         | 0.93×         | 0.94×         | 1.35×       | 0.73×         |
| SSIMULACRA2 85         | graphics | 1.60×         | 1.40×         | 1.23×         | 1.77×       | 1.01×         |
| CPU, AVIF q50's score  | photos   | 0.13×         | 1.02×         | 2.16×         | 0.28×       | 0.48×         |
| CPU, AVIF q50's score  | graphics | 0.15×         | 1.25×         | 2.46×         | 0.26×       | 0.61×         |

"AVIF q50's score" is the score the proxy's shipped AVIF reaches on that case, which is the quality a visitor gets today. The pooled medians, p10–p90 ranges, SSIMULACRA2 70 and the per-image tables are in `raw/analysis.md`. Pooled at the shipped quality, JXL is 1.16–1.27× AVIF on SSIMULACRA2. That number mixes the two groups and describes neither.

- **Photos.** At the shipped quality, efforts 5 and 7 come within 6–8% of AVIF. Across cases JXL e7 needs 0.96–1.21× AVIF's bytes, and wins only on the 1920w dirt texture (0.96×) and foliage (0.99×). JXL pulls ahead only at SSIMULACRA2 85, a quality the proxy does not ship: 0.93–0.94× at the median, and 0.80× on the 1920w portrait.
- **Text, UI and graphics.** JXL loses at every effort and target at the median. The only per-image case below 1× is the saturated gradient at 1920w and SSIMULACRA2 85 (0.91× at e5, 0.97× at e7). This is against an AVIF that is already 4:2:0, which the 2026-12-03 quality match found weak on text.
- **Effort 3.** It needs 0.13× AVIF's CPU on photos (10–90 ms against 41–845 ms per encode) for 1.15× the bytes. Against the proxy's WebP fallback it needs 0.81× the bytes for 0.48× the CPU. JXL e3 is a fast-path trade, not a byte saving.

### Memory

Peak RSS of `cjxl`, single-threaded, median / max across every encode in the sweep, in MB:

| width | e3        | e5        | e7        |
| ----- | --------- | --------- | --------- |
| 640   | 25 / 33   | 28 / 36   | 43 / 82   |
| 1200  | 57 / 77   | 64 / 88   | 100 / 165 |
| 1920  | 136 / 186 | 158 / 218 | 232 / 453 |

That is the whole process, PNG decode included. The 453 MB maximum is `neom-landscape` at 1920w, e7, d4.

At 1920w the comparison is one AVIF q50 encode at the proxy's settings, run in a fresh Node process (`harness/avif-rss.cjs`, `raw/rss-1920.tsv`). It peaks at 127–168 MB. The same process with the encode skipped peaks at 81–85 MB, so the encode adds 45–85 MB. cjxl e7's maximum per image is 212–453 MB. Comparing cjxl's whole process with AVIF's increment overstates the gap by cjxl's own baseline, which was not measured. Even so, e7 needs several times AVIF's memory at this width. e3 sits at 136 / 186 MB.

### Lossless JPEG recompression

`cjxl` turns a JPEG into a JXL that `djxl` restores bit for bit (`raw/transcode.tsv`). On the five corpus JPEGs that is 0.83–0.89× the bytes, with all five round trips identical. It applies only when the proxy serves a JPEG at its original size, which is not the resize path.

### How the proxy could encode JPEG XL

| path                                        | status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| prebuilt sharp                              | No. Both sharp 0.35.3 / libvips 8.18.3 (the lockfile's) and 0.35.6 / 8.18.8 (latest) throw `VipsOperation: class "jxlsave_buffer" not found`, and `sharp.format.jxl` is false in both directions. The subagent reports that sharp's WASM build passes `--disable-jxl`.                                                                                                                                                                                                                                                                     |
| sharp on a global libvips built with libjxl | Works per sharp's install docs (`SHARP_FORCE_GLOBAL_LIBVIPS`, libvips ≥ 8.18.8). It is the per-platform build burden ADR 0009 declines.                                                                                                                                                                                                                                                                                                                                                                                                    |
| Rust engine (#103)                          | `jxl-rs` decodes only (subagent-reported). libjxl itself is BSD-3-Clause, and so is `jpegxl-src`, the crate that vendors it with cmake. The binding crates `jpegxl-sys` 0.14.0 and `jpegxl-rs` 0.17.0 are **GPL-3.0-or-later**, against this repo's MIT. A Rust engine would need its own thin FFI to libjxl. `jxl-encoder` 0.3.4 is pure-Rust lossy but **AGPL-3.0 or commercial**. `jixel` 0.5.15 (BSD-3 / Apache-2.0, a libjxl-tiny port) is the only permissive lossy option, and it was not measured. `zune-jpegxl` is lossless only. |
| WASM (`@jsquash/jxl`)                       | Subagent-reported: 1.3.0, published 2025-07-12. It bundles a January 2022 libjxl, and its README calls Node support limited.                                                                                                                                                                                                                                                                                                                                                                                                               |
| imgproxy provider                           | Already possible, with no proxy change. `IMGPROXY_AUTO_JXL` negotiates on `Accept`, ranked JXL > AVIF > WebP, open source, no animation. Per these numbers it should stay off.                                                                                                                                                                                                                                                                                                                                                             |
| ipx provider                                | No. Subagent-reported: JXL is an input format only (`src/ipx.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Checked and not checked

- **Checked by running:** the Chrome 158 header and decode; both sharp versions lacking JXL; every number in the tables; the bit-exact JPEG round trip; the passthrough of an unsupported upstream mime (read in `apps/cache/src/server.ts:557-561`).
- **Read here from a primary source:** the caniuse data; Firefox's `image.jxl.enabled` at the 158 tag; the imgproxy `IMGPROXY_AUTO_JXL` / `IMGPROXY_ENFORCE_JXL` docs; the crates.io licenses; libjxl's LICENSE; the SSIMULACRA2 README's score bands.
- **Subagent-reported, not re-read here:** the Chrome 155 flag flip and stable date; the Firefox and Safari `Accept` strings; the Edge finding; `jxl-rs` being decode-only; the ipx output list; `@jsquash/jxl`; sharp's WASM flag.
- **Metric bias.** `cjxl -d` targets butteraugli, and SSIMULACRA2 comes from the same research group. DSSIM is the check from outside that family, and it puts JXL slightly further behind. Neither metric is a human panel.
- **cjxl is a ceiling for libjxl, not for an in-proxy encoder.** `jixel` and `jxl-encoder` were not measured. A permissive Rust encoder is likely to do worse than libjxl, not better.
- **Thread count.** AVIF runs with `sharp.concurrency(1)`. Per the 2026-12-03 proxy-rewrite investigation, aom's bytes vary with libvips' thread count, and production may run more threads. At 1.06× on photos, a few percent of thread noise matters.
- **CPU is coarse.** `/usr/bin/time` reports 10 ms ticks, so e3 at 640w (10 ms) is a bound, not a measurement. cjxl's figure includes process start and PNG decode, and AVIF's is in-process `process.cpuUsage`. Each point is one encode, not a median, on arm64 only. The order of magnitude (e3 ≈ 0.14× AVIF) is the claim. The decimals are not.
- Not checked: browser decode time and memory for JXL against AVIF, animated JXL, HDR and wide gamut, alpha (the references are opaque sRGB), Edge's actual header, and Safari 17's or 26's observed behaviour.
- **The machine was not idle throughout.** Headless Chrome ran for a few seconds during the main sweep, and `transcode.sh` ran during the WebP pass.
- The corpus is the ten-image set from the 2026-12-03 AVIF quality match (PR #99). It lives outside the repo because one source is a 63 MB PNG, so the results cannot be regenerated from the repo alone. `lowlight-render` is under 1200 px and `ice-sky` under 1920 px, which gives 27 cases rather than 30.

## Reproduce

From the repo root, after `npm ci`, you need these on `PATH`:

- `cjxl`/`djxl` 0.13.0 (`brew install jpeg-xl`).
- `ssimulacra2_rs` 0.5.2. Its `cargo install` fails on macOS without VapourSynth (`ld: library 'vapoursynth' not found`), so this run used the binary built for the 2026-12-03 quality match.
- `dssim` 3.5.1 (`cargo install dssim`).

Set `$CORPUS` to the ten source images, then run:

```sh
node docs/research/2026-12-04-jpegxl/harness/sweep.cjs "$CORPUS" > docs/research/2026-12-04-jpegxl/raw/sweep.tsv
CODECS=webp,jxl JXL_DISTANCES=7,8,10 NO_HEADER=1 node docs/research/2026-12-04-jpegxl/harness/sweep.cjs "$CORPUS" >> docs/research/2026-12-04-jpegxl/raw/sweep.tsv
node docs/research/2026-12-04-jpegxl/harness/analyse.cjs docs/research/2026-12-04-jpegxl/raw/sweep.tsv > docs/research/2026-12-04-jpegxl/raw/analysis.md
docs/research/2026-12-04-jpegxl/harness/transcode.sh "$CORPUS" > docs/research/2026-12-04-jpegxl/raw/transcode.tsv
```

`raw/rss-1920.tsv` comes from running `harness/avif-rss.cjs` under `/usr/bin/time -l` for each `scratch/ref/*-1920.png`, once with the encode and once with `baseline`.

The full run takes about 70 minutes on the machine above. Leave the machine otherwise idle, because CPU is a column.

## Feeds

- ADR `0009-format-matrix`, lines 25–26 ("JXL is additionally at 0% browser support") and 94–95 ("0% browser support … makes this unjustifiable"). The premise is stale. The conclusion holds for the default format on bytes and build cost. Effort 3 as a fast path is unsettled. Updating the ADR is a separate decision.
- `docs/research/image-format-coverage.md` §8. Its browser line is the stale one. That file is a snapshot, so it is not edited.
- ADR `0010-unimprovable-formats` keeps refusing JXL input. A JXL upstream is now plausible. `image/jxl` is not in `supportedMimes`, so `server.ts:557-561` relays it unchanged, including to Edge, which cannot decode it.
