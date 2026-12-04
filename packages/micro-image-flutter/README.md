# micro_image

A Flutter widget that loads each image from a micro-image proxy at the width its box needs.

Flutter lays the widget out before anything is fetched, so the widget knows the box's width in
physical pixels. It rounds that up to the proxy's width ladder (100 px steps, up to 1900 px) and
requests one WebP. A 5272 px, 3.5 MB photo shown full-width on a phone arrives as a 75 KB image,
and decodes to 4.1 MB instead of 79 MB.

On a simulated 4G link, that image was ready to paint in 261 ms, against 3,573 ms for
`Image.network` on the original. The benchmark and its limits are in
[`docs/research/2026-12-04-flutter-proxy-spike`](../../docs/research/2026-12-04-flutter-proxy-spike/).

## Install

Not on pub.dev yet. Depend on it from git:

```yaml
dependencies:
  micro_image:
    git:
      url: https://github.com/veksen/micro-image
      path: packages/micro-image-flutter
```

## Use

Point a `MicroImageConfig` at your proxy, then use `MicroImage` where you would use
`Image.network`:

```dart
MicroImageConfig(
  cacheProxyUrl: 'https://images.example.com/cache',
  child: MaterialApp(
    home: MicroImage(
      src: 'https://example.com/photos/hero.jpg',
      aspectRatio: 3 / 2,
      intrinsicWidth: 4000,
      semanticLabel: 'A ridge line at dawn',
    ),
  ),
);
```

The widget fills the width it is given. In a row or a horizontal list, where the width is
unbounded, it takes the screen width.

### Pass the aspect ratio

`aspectRatio` is required. It sizes the box before the image arrives, so nothing jumps when the
image loads. Take it from wherever the image came from: your CMS, your API, or the file itself.

The proxy cannot report an image's size yet. When it can, looking it up will cost one round trip
before the image request starts. On the 4G link that round trip cost about 170 ms, enough to make a small
source slower than plain `Image.network` (388 ms against 340 ms). Knowing the ratio up front is
always faster.

### Pass the intrinsic width when you have it

`intrinsicWidth` caps the requested width at the source's width, so a 900 px image is never asked
for at 1000. It is optional: the proxy never upscales, so leaving it out costs at most one
redundant cache entry.

## Options

| Parameter                        | Default                       | What it does                                        |
| -------------------------------- | ----------------------------- | --------------------------------------------------- |
| `MicroImageConfig.cacheProxyUrl` | `http://localhost:4000/cache` | The proxy's `/cache` endpoint                       |
| `MicroImageConfig.format`        | `webp`                        | Output format; `original` keeps the source's format |
| `MicroImageConfig.quality`       | proxy's default               | Encoder quality, 1–100                              |
| `MicroImage.format`, `.quality`  | the config's                  | Per-image overrides                                 |
| `MicroImage.fit`                 | `BoxFit.cover`                | How the image fills its box                         |

`alignment`, `semanticLabel`, `excludeFromSemantics` and `errorBuilder` pass through to `Image`.

AVIF is opt-in because Flutter decodes it only where the platform does. WebP decodes everywhere.

## What it does not do yet

- **No placeholder.** The box is empty until the image arrives.
- **Only the micro-image proxy.** The web package's `ipx` and `imgproxy` providers are not ported.
- **No size lookup.** See above; `aspectRatio` stays required until the proxy can report sizes.
- **No intrinsic sizing.** The widget reads its width from layout, so it throws inside
  `IntrinsicHeight` or `IntrinsicWidth`. Give it a width from its parent instead.

## How it stays in step with the web package

Dart cannot import the web package's TypeScript, so this package reimplements two things: the
proxy URL grammar and the width ladder. Both packages test against one file,
[`packages/micro-image-image/src/vectors.json`](../micro-image-image/src/vectors.json). A change
to either implementation that breaks a vector fails both test suites.
