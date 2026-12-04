---
status: accepted
---

# Flutter gets its own widget, kept in step with the web package by shared test vectors

Decided 2026-12-04, on the benchmark in
[`docs/research/2026-12-04-flutter-proxy-spike`](../research/2026-12-04-flutter-proxy-spike/).

## Context

The proxy serves any HTTP client, so a Flutter app could already use it by building URLs by hand.
The question was whether a Flutter package is worth shipping. The bar, set before measuring: build
it only if loading through the proxy beats the generic Flutter image, `Image.network(original)`.

It did, in all 12 throttled cells: 1.6× faster for a 164 KB source on a 9 Mbps link, up to 84×
for a 4 MB source on a 1.6 Mbps link. The win is bytes (3.5 MB down to 75 KB) and decoded memory
(79 MB down to 4 MB). The benchmark ran a macOS desktop release build over a simulated link, not a
phone on a cellular network.

Three facts shape the package:

- **Flutter knows the box before it fetches.** Layout runs before the image request, so the
  widget can pick the width directly. The web needs `srcset` and `sizes` to let the browser make
  that choice; Flutter has no use for either.
- **Dart cannot import the shared core.** The URL grammar and the width ladder have to be
  reimplemented, which is exactly the divergence the `ImageMeta` contract exists to prevent.
- **The proxy has no size endpoint.** Nothing can report a source's dimensions at runtime, so the
  widget cannot reserve its box unless the caller says how big it is.

## Decision

Ship `packages/micro-image-flutter` (pub name `micro_image`) with a `MicroImage` widget:

- It reads its box width from layout, multiplies by the device pixel ratio, rounds up to the web
  component's ladder (100 px steps, capped at 1900 px and at the intrinsic width), and requests one
  WebP from the micro-image proxy.
- **`aspectRatio` is required.** When the proxy gains a size endpoint, the ratio can become
  optional, with the lookup as a fallback. The lookup will cost a round trip: about 170 ms on the
  4G link, enough that a 164 KB source took 388 ms against 340 ms for plain `Image.network`. That
  loss is accepted for callers who cannot supply a ratio; the README tells everyone else to pass it.
- **One file keeps the two implementations identical.** `packages/micro-image-image/src/vectors.json`
  holds URL and ladder cases generated from the TypeScript. The TypeScript and Dart suites both
  assert against it.
- **`publish_to: none`.** Publishing to pub.dev is a separate decision. Until then it installs
  from git.

## Consequences

- **Trust lost to speed.** `VISION.md` says no framework package ships before the core is stable,
  and that a new framework costs hundreds of lines on one core. This package ships early and shares
  no code with the core. The vectors limit the damage: a change to the URL grammar or the ladder
  that skips Dart fails CI. Anything the vectors do not cover, such as a new `ImageMeta` field, can
  still drift.
- **Flutter is a second client, not an adapter.** The adapter rules in `VISION.md` (find `<Image>`,
  rewrite it, hoist a `?micro` import) do not apply. Flutter has no build-time path in this design.
- **WebP, not negotiation.** On native platforms `NetworkImage` sends no `Accept` header at all:
  dart:io's client sends only `user-agent` and `accept-encoding`, and `NetworkImage` adds only
  the headers its caller passes. The proxy would keep the source format, so the widget names one. Flutter decodes WebP on every platform; AVIF only where the platform decoder
  does, so it is opt-in.
- **Not measured:** a phone, a real network, quality-matched output, and a CDN that already serves
  resized JPEGs. Against a hand-built proxy URL the package cannot be faster, because it sends the
  same request. What it adds is choosing the width.
- **Missing for now:** placeholders, and the `ipx` and `imgproxy` providers.
