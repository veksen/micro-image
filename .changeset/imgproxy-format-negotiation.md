---
"@micro-image/image": patch
---

Let imgproxy choose the output format and quality.

When the caller set no `format` and no `quality`, imgproxy URLs used to end in `.jpg` and carry
`q:75`. The extension forced JPEG even for a browser that accepts AVIF. imgproxy URLs now carry
an extension only when `generatorOptions.format` is set, and `q:` only when
`generatorOptions.quality` is set.

To get AVIF and WebP, run imgproxy with `IMGPROXY_AUTO_AVIF=true`, `IMGPROXY_AUTO_WEBP=true` and
`IMGPROXY_FORMAT_QUALITY=avif=50`. Measured on imgproxy 4.0.26 with those settings, a 400px cut
of a 1600px JPEG photo goes from 9,666 bytes of JPEG to 5,970 bytes of AVIF.

A deployment without those variables keeps the source format. A JPEG source stays JPEG, now at
the server's `IMGPROXY_QUALITY` (80 by default) instead of 75: 11,000 bytes instead of 9,666 for
the same cut. A GIF source stays GIF, which imgproxy cuts to its first frame by default: 15,639
bytes instead of a 6,851-byte JPEG for a 400px cut of a 19-frame GIF. With the variables set,
the same cut is 3,713 bytes of AVIF.

`format: "original"` used to produce a URL ending in `.original`, which imgproxy answers with a 404. It now produces the same URL as no format.

The ipx provider is unchanged: `<Image>` still sends it quality 75.
