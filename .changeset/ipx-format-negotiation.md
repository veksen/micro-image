---
"@micro-image/image": patch
---

Let ipx serve AVIF and WebP, and stop sending it quality 75.

When the caller set no `format` and no `quality`, ipx URLs carried `quality_75` and no format, so
ipx served the source format whatever the browser accepted. ipx URLs now carry `format_auto`, and
`quality_` only when `generatorOptions.quality` is set. ipx picks AVIF, WebP or JPEG from the
`Accept` header and encodes at sharp's defaults: 50 for AVIF, 80 for WebP and JPEG. No ipx setting
is needed.

Measured on ipx 4.1.0, a 400px cut of the docs' landscape photo goes from 16,906 bytes of JPEG to
8,242 bytes of AVIF, at 1900px from 269,172 to 123,214. The AVIF scores 4–5 SSIMULACRA2 points
below the JPEG it replaces. A WebP-only browser gets 0.85× today's bytes at the same score at
400px. A JPEG-only browser gets 1.14–1.18× the bytes at quality 80 instead of 75.

Responses now vary on `Accept`, so a CDN in front of ipx has to include `Accept` in its cache key.

A source whose path ends in `.gif` or `.svg` gets no format and keeps its source format, as before:
`format_auto` would turn an animated GIF into a still and rasterize an SVG. For an animated GIF or
an SVG served from a URL without that extension, pass `format: "original"`.

`format: "original"` used to send `format_original`, which ipx answers by rasterizing an SVG source
to JPEG. It now sends no format, which keeps the source format.
