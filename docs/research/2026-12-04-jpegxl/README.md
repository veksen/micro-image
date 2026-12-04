# Should the proxy serve JPEG XL now that Chrome and Firefox decode it?

Not yet. The browser premise behind ADR 0009's refusal is gone: Chrome 155 and Firefox 158 decode JPEG XL by default and send `image/jxl` in their image `Accept`. But at the quality the proxy ships, reference `cjxl` needs a median 1.16–1.27× the bytes of the proxy's own AVIF on SSIMULACRA2 and 1.19–1.31× on DSSIM, across 27 image × width cases. Every browser that decodes JXL also decodes AVIF. JXL reaches parity only at SSIMULACRA2 85, a quality the proxy does not ship, and loses by 1.2–1.7× on text and UI. The prebuilt sharp still cannot encode it.

**Measured on.** 2026-12-04, commit `52f84f6`, Apple M2 Max (12 cores), macOS 26.5.1, Node 24.22.3. AVIF and WebP come from sharp 0.35.3 / libvips 8.18.3 / aom 3.14.1, the versions the lockfile resolves. JPEG XL comes from libjxl 0.13.0 `cjxl`/`djxl` (Homebrew bottle). Metrics are `ssimulacra2_rs` 0.5.2 and `dssim` 3.5.1. The browser check used Chrome 158.0.8127.108.

## Results

### Browsers

| engine                  | decodes JXL by default | `image/jxl` in image `Accept`                    | source                                                                                   |
| ----------------------- | ---------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Chrome / Android Chrome | 155 (2026-10-06)       | yes, first in the header                         | observed, plus `third_party/blink/common/features.cc` (`kJXLImageFormat` enabled at 155) |
| Firefox                 | 158 (2026-10-13)       | yes, after `image/avif`                          | Bug 2065096; `image.jxl.enabled: true` at `FIREFOX_158_0_RELEASE`                        |
| Safari                  | 17.0, partial          | yes                                              | WebKit 17.0 release post; `CachedResourceRequest.cpp`                                    |
| Edge, Samsung Internet  | no                     | not observed, and no Microsoft source either way | caniuse; no mention in the Edge 155, 156 or 158 release notes                            |

caniuse `jpegxl` (data of 2026-12-04) is 62.53% full and 15% partial, against 96.37% for AVIF. Safari's partial means still images only, with no animation and no progressive decoding. Every engine on the JXL list is also on the AVIF list.

Chrome 158, observed against a local server, sends this for both an `<img>` with a `.jxl` extension and one without:

```
image/jxl,image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8
```

It decoded both images (`naturalWidth` 640). `negotiateFormat` (`apps/cache/src/server.ts`) only ranks `avif` and `webp`, so these clients still get AVIF today.

### Bytes and CPU at equal quality

Both codecs encode the same lossless reference PNG (a sharp resize of the source to 640, 1200 and 1920 px wide). Each codec's bytes at a target score come from log-linear interpolation on its Pareto frontier. AVIF uses the proxy's settings: effort 3, 4:2:0, swept q30–90. WebP uses sharp's `webp({ quality })`, swept q40–95. JPEG XL uses `cjxl -d 0.5…10` at efforts 3, 5 and 7, where 7 is libjxl's default. Medians across image × width, with ratios below 1 favouring the codec on the left:

| target                  | JXL e3 / AVIF | JXL e5 / AVIF | JXL e7 / AVIF | WebP / AVIF | JXL e7 / WebP |
| ----------------------- | ------------- | ------------- | ------------- | ----------- | ------------- |
| AVIF q50's SSIMULACRA2  | 1.27×         | 1.16×         | 1.19×         | 1.42×       | 0.79×         |
| AVIF q50's DSSIM        | 1.31×         | 1.19×         | 1.21×         | 1.45×       | 0.79×         |
| SSIMULACRA2 70          | 1.20×         | 1.11×         | 1.11×         | 1.40×       | 0.80×         |
| SSIMULACRA2 85          | 1.04×         | 1.01×         | 1.01×         | 1.42×       | 0.71×         |
| CPU at AVIF q50's score | 0.14×         | 1.11×         | 2.22×         | 0.28×       | 8.41×         |

"AVIF q50's score" means the score the proxy's shipped AVIF reaches on that case. That is the quality a visitor gets today. The p10–p90 range and the case counts are in `raw/analysis.md`.

Per image, the result splits by content:

- **Photos** (dirt, foliage, ice, neom, skin, lowlight) at AVIF q50's SSIMULACRA2: JXL e7 needs 0.96–1.21× AVIF's bytes. At SSIMULACRA2 85 it needs 0.73–1.04×, and the high-detail portrait reaches 0.80× at 1920w. JXL wins only above the proxy's quality.
- **Text, UI and flat graphics** (flat-graphic-text, saturated-gradient, ui-dark, ui-text-light) need 1.21–1.66× at e7 and 1.66–2.44× at e3, against an AVIF that is already 4:2:0. The gap persists at SSIMULACRA2 85, where the one exception is the saturated gradient at 1920w (0.97×).
- **The one cheap win** is effort 3. It is 0.14× AVIF's CPU (10–110 ms against 41–845 ms) for 1.27× the bytes. It beats WebP on both axes at the shipped quality: 0.84× the bytes for 0.55× the CPU.

### Memory

Peak RSS of `cjxl`, single-threaded, median / max across every encode, in MB:

| width | e3        | e5        | e7        |
| ----- | --------- | --------- | --------- |
| 640   | 25 / 33   | 28 / 36   | 43 / 82   |
| 1200  | 57 / 77   | 64 / 88   | 100 / 165 |
| 1920  | 136 / 186 | 158 / 218 | 232 / 453 |

This is the whole process, PNG decode included. A worst-case 453 MB for one 1920w encode at e7 is a real cost on a small host.

### Lossless JPEG recompression

`cjxl` turns a JPEG into a JXL that `djxl` restores bit for bit (`raw/transcode.tsv`). On the five corpus JPEGs that is 0.83–0.89× the bytes, with all five round trips identical. It applies only when the proxy serves a JPEG at its original size, which is not the resize path.

### How the proxy could encode JPEG XL

| path                                        | status                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| prebuilt sharp                              | No. sharp 0.35.6 / libvips 8.18.8 throws `VipsOperation: class "jxlsave_buffer" not found`, and `sharp.format.jxl` is false in both directions. sharp's WASM build passes `--disable-jxl`.                                                                                                                                                                                          |
| sharp on a global libvips built with libjxl | Works per sharp's install docs (`SHARP_FORCE_GLOBAL_LIBVIPS`, libvips ≥ 8.18.8). It is the per-platform build burden ADR 0009 declines.                                                                                                                                                                                                                                             |
| Rust engine (#103)                          | `jxl-rs` decodes only. `jpegxl-rs` 0.17.0 binds libjxl 0.13.0, needs cmake and C++ to vendor it, and is **GPL-3.0-or-later**, against this repo's MIT. `jxl-encoder` 0.3.4 is pure-Rust lossy but **AGPL-3.0 or commercial**. `jixel` 0.5.15 (BSD-3 / Apache-2.0, a libjxl-tiny port) is the only permissive lossy option, and it was not measured. `zune-jpegxl` is lossless only. |
| WASM (`@jsquash/jxl`)                       | 1.3.0, published 2025-07-12. It bundles a January 2022 libjxl, and its README calls Node support limited.                                                                                                                                                                                                                                                                           |
| imgproxy provider                           | Already possible, with no proxy change. `IMGPROXY_AUTO_JXL` negotiates on `Accept`, ranked JXL > AVIF > WebP, open source, no animation. Per these numbers it should stay off.                                                                                                                                                                                                      |
| ipx provider                                | No. JXL is an input format only.                                                                                                                                                                                                                                                                                                                                                    |

## Checked and not checked

- Checked by running: the Chrome 158 header and decode, sharp 0.35.3 and 0.35.6 lacking JXL, every number in the tables, and the bit-exact JPEG round trip.
- Checked against primary source by a research subagent, then spot-checked: the Chrome 155 feature flip in `features.cc` and the Firefox pref at the 158 tag were read from source. The spot-check re-read the Firefox pref at `FIREFOX_158_0_RELEASE`, the imgproxy `IMGPROXY_AUTO_JXL` / `IMGPROXY_ENFORCE_JXL` docs and the crates.io licenses. Firefox's and Safari's `Accept` strings were read from source, not observed.
- **Metric bias.** `cjxl -d` targets butteraugli, and SSIMULACRA2 comes from the same research group. DSSIM is the check from outside that family, and it puts JXL slightly further behind. Neither metric is a human panel.
- **cjxl is a ceiling for libjxl, not for an in-proxy encoder.** `jixel` and `jxl-encoder` were not measured. A permissive Rust encoder is likely to do worse than libjxl, not better.
- **CPU is coarse.** `/usr/bin/time` reports 10 ms ticks, so e3 at 640w (10 ms) is a bound, not a measurement. cjxl's figure includes process start and PNG decode, and AVIF's is in-process `process.cpuUsage`. Each point is one encode, not a median, on arm64 only. The order of magnitude (e3 ≈ 0.14× AVIF) is the claim. The decimals are not.
- Not checked: browser decode time and memory for JXL against AVIF, animated JXL, HDR and wide gamut, alpha (the references are opaque sRGB), Edge's actual header, and Safari 17's or 26's observed behaviour.
- The corpus is the ten-image set from the 2026-12-03 AVIF quality match (PR #99). It lives outside the repo because one source is a 63 MB PNG, so the results cannot be regenerated from the repo alone. `lowlight-render` is under 1200 px and `ice-sky` under 1920 px, which gives 27 cases rather than 30.

## Reproduce

From the repo root, after `npm ci`, with `cjxl`/`djxl` 0.13.0 (`brew install jpeg-xl`), `ssimulacra2_rs` 0.5.2 and `dssim` 3.5.1 (`cargo install dssim`) on `PATH`, and `$CORPUS` pointing at the ten source images:

```sh
node docs/research/2026-12-04-jpegxl/harness/sweep.cjs "$CORPUS" > docs/research/2026-12-04-jpegxl/raw/sweep.tsv
CODECS=webp,jxl JXL_DISTANCES=7,8,10 NO_HEADER=1 node docs/research/2026-12-04-jpegxl/harness/sweep.cjs "$CORPUS" >> docs/research/2026-12-04-jpegxl/raw/sweep.tsv
node docs/research/2026-12-04-jpegxl/harness/analyse.cjs docs/research/2026-12-04-jpegxl/raw/sweep.tsv > docs/research/2026-12-04-jpegxl/raw/analysis.md
docs/research/2026-12-04-jpegxl/harness/transcode.sh "$CORPUS" > docs/research/2026-12-04-jpegxl/raw/transcode.tsv
```

The full run takes about 70 minutes on the machine above. Leave the machine otherwise idle, because CPU is a column.

## Feeds

- ADR `0009-format-matrix`, lines 25–26 ("JXL is additionally at 0% browser support") and 94–95 ("0% browser support … makes this unjustifiable"). The premise is stale. The conclusion still holds, now on bytes and build cost rather than browser support. Updating the ADR is a separate decision.
- `docs/research/image-format-coverage.md` §8. Its browser line is the stale one. That file is a snapshot, so it is not edited.
- ADR `0010-unimprovable-formats` keeps refusing JXL input. A JXL upstream is now plausible, and it would pass through unchanged to Edge, which cannot decode it.
