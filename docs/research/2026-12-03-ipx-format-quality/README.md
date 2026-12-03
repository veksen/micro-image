# What should `<Image>` ask ipx for when the caller sets no format or quality?

`format_auto` with no quality, except for `.gif` and `.svg` sources, which get no format. ipx only negotiates AVIF or WebP when the URL carries `format_auto`, and with no quality it encodes at sharp's defaults: 50 for AVIF, 80 for WebP and JPEG. On the docs' landscape photo that serves AVIF at 0.46–0.49× today's bytes, 4–5 SSIMULACRA2 points below today's JPEG. `format_auto` turns an animated GIF into a still and rasterizes an SVG, and no modifier prevents both on every ipx version.

**Measured on.** 2026-12-03, commit `9227c35` plus this branch's `providers/ipx.ts`, Apple M2 Max (12 cores), macOS 26.5.1, Node 24.22.3. ipx 4.1.0 (sharp 0.35.6, libvips 8.18.8), 3.1.3 (sharp 0.34.5, libvips 8.17.3), 2.1.2 and 1.3.2 (both sharp 0.32.6, libvips 8.14.5), each serving local files with no options. References resized with sharp 0.35.3 (libvips 8.18.3). `ssimulacra2_rs` 0.5.2.

## Results

### Bytes per URL and browser

ipx 4.1.0, sizes in bytes. "Today" is `width_N,quality_75`, which `<Image>` sent before this change. "New" is what `generateUrl` now builds: `width_N,format_auto`. Every response was requested twice and matched.

| Source            | URL   | AVIF browser | WebP-only browser | JPEG-only browser |
| ----------------- | ----- | ------------ | ----------------- | ----------------- |
| `neom.jpg` 400w   | today | jpeg 16,906  | jpeg 16,906       | jpeg 16,906       |
| `neom.jpg` 400w   | new   | avif 8,242   | webp 14,454       | jpeg 19,338       |
| `neom.jpg` 1900w  | today | jpeg 269,172 | jpeg 269,172      | jpeg 269,172      |
| `neom.jpg` 1900w  | new   | avif 123,214 | webp 227,932      | jpeg 316,495      |
| `photo.jpg` 400w  | today | jpeg 10,012  | jpeg 10,012       | jpeg 10,012       |
| `photo.jpg` 400w  | new   | avif 4,990   | webp 6,786        | jpeg 11,286       |
| `photo.jpg` 1900w | today | jpeg 202,343 | jpeg 202,343      | jpeg 202,343      |
| `photo.jpg` 1900w | new   | avif 80,350  | webp 195,774      | jpeg 210,020      |

New URLs answer with `Vary: Accept`. ipx 3.1.3, 2.1.2 and 1.3.2 pick the same format in every cell. Their WebP and JPEG bytes are identical; their AVIF differs (8,426–8,688 B and 112,582–113,036 B for `neom.jpg`), because each bundles a different sharp. Full output: `raw/formats.txt`.

### Quality at those bytes

SSIMULACRA2 against a lossless resize of the source to the same dimensions, `neom.jpg`, ipx 4.1.0. Higher is better.

| URL → format                    | 400w bytes     | 400w score | 1900w bytes     | 1900w score |
| ------------------------------- | -------------- | ---------- | --------------- | ----------- |
| today → JPEG q75                | 16,906         | 75.01      | 269,172         | 71.28       |
| `format_auto` → AVIF (q50)      | 8,242 (0.49×)  | 70.95      | 123,214 (0.46×) | 66.15       |
| `format_auto` → WebP (q80)      | 14,454 (0.85×) | 74.98      | 227,932 (0.85×) | 68.46       |
| `format_auto` → JPEG (q80)      | 19,338 (1.14×) | 77.66      | 316,495 (1.18×) | 74.44       |
| `format_auto,quality_75` → AVIF | 18,521 (1.10×) | 85.12      | 323,003 (1.20×) | 80.88       |
| `format_auto,quality_75` → WebP | 11,670 (0.69×) | 71.43      | 175,092 (0.65×) | 62.86       |

A quality sweep through ipx (`raw/ssimulacra2-neom.tsv`) puts today's JPEG score at AVIF q55–60: 9,750–11,836 B at 400w and 150,837–187,973 B at 1900w. WebP needs q80 at 400w and between q80 and q85 at 1900w.

ipx takes one quality for every format, before it negotiates. No single value matches today's JPEG in all three formats. Keeping 75 overshoots AVIF by about 10 points at 1.10–1.20× today's bytes. Sending none gives AVIF the q50 the micro-image proxy also uses.

### GIF and SVG sources

`anim.gif` (`apps/docs/public/sniffa.gif`, 220×220, 18 frames, 1,800 ms) at 400w, from a browser that accepts AVIF and WebP (`raw/frames.txt`):

| URL                               | ipx 4.1.0                 | ipx 3.1.3                 | ipx 2.1.2 and 1.3.2 |
| --------------------------------- | ------------------------- | ------------------------- | ------------------- |
| today, `quality_75`               | gif, 17 frames            | gif, 17 frames            | gif, 18 frames      |
| **new, no format**                | gif, 17 frames            | gif, 17 frames            | gif, 18 frames      |
| `format_auto` (rejected)          | avif, 1 frame             | avif, 1 frame             | avif, 1 frame       |
| `format_auto,animated` (rejected) | webp, 17 frames, 92,756 B | webp, 17 frames, 92,756 B | avif, 1 frame       |

Every animated output runs 1,800 ms. ipx 3 and 4 read only the first frame unless the URL says `animated` or the output is GIF; with `animated`, they negotiate between WebP and GIF only. ipx 1 and 2 ignore `animated` under `format_auto`. `format_auto,animated` would have served animated WebP at 0.45× the GIF's 207,924 B on ipx 3 and 4, but a still on ipx 1 and 2, so a `.gif` source gets no format.

An SVG served without an extension (`logo-noext`):

| URL               | ipx 4.1.0    | ipx 3.1.3    | ipx 2.1.2 and 1.3.2 |
| ----------------- | ------------ | ------------ | ------------------- |
| no format         | svg          | svg          | svg                 |
| `format_auto`     | avif         | avif         | avif                |
| `format_svg`      | svg          | jpeg 4,125 B | jpeg 4,125 B        |
| `format_original` | jpeg 4,125 B | jpeg 4,125 B | jpeg 4,125 B        |

Only a URL with no format keeps an SVG on every version, so a `.svg` source gets no format, and `format: "original"` now sends no format too. The same URL keeps an extensionless GIF animated.

An animated WebP source was already served as a still before this change (`width_400,quality_75`, 1 frame), so `format_auto` costs it nothing.

## Checked and not checked

- Checked: every URL in the tables was built by the real `generateUrl` (or rebuilt from today's modifier list) and requested twice against running ipx 4.1.0, 3.1.3, 2.1.2 and 1.3.2.
- Checked: ipx has no per-format quality setting. The `quality` modifier sets one value that ipx passes to sharp's `toFormat` (ipx 4.1.0 `dist/_chunks/node-fs.mjs`, `sharp.toFormat(format, { quality })`; the same call in 3.1.3).
- Checked: `format_auto` is required. No server option makes a URL without it negotiate; `autoFormats` / `IPX_AUTO_FORMATS` in ipx 4 only limits what `format_auto` picks from.
- Not checked: quality on images other than `neom.jpg`. `photo.jpg` is the generated benchmark fixture, whose grain is unlike a photo. Its scores are in `raw/ssimulacra2-photo.tsv`: AVIF beats today's JPEG at 400w (80.96 against 79.52) and falls well behind at full size (62.93 against 80.62).
- Not checked: ipx before 1.3.2, and browsers' rendering of each format.
- `ssimulacra2_rs` is the Rust port. The ranking should hold against libjxl's tool; absolute scores may differ.

## Reproduce

From the repo root, with `ssimulacra2_rs` 0.5.2 on `PATH` (`cargo install ssimulacra2_rs --version 0.5.2`):

```sh
(cd apps/cache && ../../node_modules/.bin/tsx ../../docs/research/2026-12-03-ipx-format-quality/harness/fixtures.mts)
docs/research/2026-12-03-ipx-format-quality/harness/serve.sh
docs/research/2026-12-03-ipx-format-quality/harness/probe.sh > docs/research/2026-12-03-ipx-format-quality/raw/formats.txt
node docs/research/2026-12-03-ipx-format-quality/harness/score.cjs neom.jpg > docs/research/2026-12-03-ipx-format-quality/raw/ssimulacra2-neom.tsv
node docs/research/2026-12-03-ipx-format-quality/harness/score.cjs photo.jpg > docs/research/2026-12-03-ipx-format-quality/raw/ssimulacra2-photo.tsv
for p in 3401 3402 3403 3404; do echo "# ipx on :$p"; node docs/research/2026-12-03-ipx-format-quality/harness/frames.cjs http://127.0.0.1:$p; done > docs/research/2026-12-03-ipx-format-quality/raw/frames.txt
pkill -f "ipx serve"; pkill -f "ipx-1.3.2/node_modules"
```

## Feeds

- #90, the default quality `<Image>` sends to ipx and imgproxy.
- `packages/micro-image-image/src/providers/ipx.ts`, `defaultFormat`.
