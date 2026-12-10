# Does a Flutter widget on the micro-image proxy paint faster than a plain `Image.network`?

Yes. On a throttled link with a warm proxy, the proxy URL was ready to paint 1.6–84× sooner than
`Image.network(original)` in all 12 cells, and no cell's p10–p90 ranges overlap. This is a win
for "use a resizing proxy" over "load the original". It does not show that a Dart package
adds speed: the package would send the same request as a hand-built proxy URL.

**Measured on.** 2026-12-04, commit `52f84f6`, MacBook Pro M2 Max (12 cores), macOS 26.5.1,
Flutter 3.50.1 (Dart 3.14.0) macOS desktop release build, Node 24.22.3, sharp 0.35.3.

## Pass rule (fixed before measuring)

A Flutter package is worth building only if, on a throttled link with a warm proxy, the median
time until the image is decoded and ready to paint of the proxy variant beats plain
`Image.network(original)` for every source and container size measured. The cold-proxy time
and the `?meta` variant are reported beside it and do not change the verdict on their own.

The rule first named time to the first painted frame. It moved to time-to-decoded before any
counted run, because two runs stalled waiting for a frame that never arrived. The cause was not
identified: disabling App Nap and floating the window did not prevent it. Paint follows decode by
one frame, the same for every variant.

## Variants

| Variant      | What the app loads                                                                    |
| ------------ | ------------------------------------------------------------------------------------- |
| `plain`      | `Image.network(original)`: the generic image the verdict is against                   |
| `cacheWidth` | `Image.network(original, cacheWidth: target)`: generic, tuned to decode small         |
| `proxy-warm` | the proxy URL at the `<Image>` ladder rung, `format=webp`, already in the proxy cache |
| `proxy-meta` | `proxy-warm`, after a `?meta`-style JSON request over the same link                   |
| `proxy-cold` | the proxy URL with a source the proxy has never seen (both caches miss)               |

Sources: `neom-landscape.jpg` (5272×3948, 3.5 MB), `skin-portrait.jpg` (3212×2691, 4.0 MB),
`ice-sky.jpg` (1500×844, 164 KB, already near display size). Targets: 1170 px (a full-width
phone image at 3×) and 540 px (a half-width tile at 3×); the ladder rounds them to 1200 and 600.

Links: `4g` is 9,000 Kbps with a 170 ms RTT; `slow4g` is 1,638.4 Kbps with a 150 ms RTT;
`local` is unthrottled loopback.

## Results

10 runs per cell, 900 cases, 0 errors. Full tables for every cell: [raw/summary.md](raw/summary.md).

### Pass rule: plain vs warm proxy, median ms

| Link   | Source         | Target | `plain` | `proxy-warm` | Speedup | Pass |
| ------ | -------------- | -----: | ------: | -----------: | ------: | ---- |
| 4g     | neom-landscape |   1170 |   3,573 |          261 |   13.7× | yes  |
| 4g     | neom-landscape |    540 |   3,584 |          203 |   17.7× | yes  |
| 4g     | skin-portrait  |   1170 |   3,897 |          237 |   16.5× | yes  |
| 4g     | skin-portrait  |    540 |   3,897 |          195 |   19.9× | yes  |
| 4g     | ice-sky        |   1170 |     340 |          215 |    1.6× | yes  |
| 4g     | ice-sky        |    540 |     341 |          191 |    1.8× | yes  |
| slow4g | neom-landscape |   1170 |  17,862 |          546 |   32.7× | yes  |
| slow4g | neom-landscape |    540 |  17,859 |          275 |   64.9× | yes  |
| slow4g | skin-portrait  |   1170 |  20,066 |          424 |   47.3× | yes  |
| slow4g | skin-portrait  |    540 |  20,051 |          239 |   83.8× | yes  |
| slow4g | ice-sky        |   1170 |     975 |          330 |    3.0× | yes  |
| slow4g | ice-sky        |    540 |     973 |          228 |    4.3× | yes  |

The closest cell is ice-sky on 4g at 1170 px: 215 ms (p10–p90 211–221) against 340 ms
(336–344).

### Every variant, 1170 px target, median ms

| Link   | Source         | `plain` | `cacheWidth` | `proxy-warm` | `proxy-meta` | `proxy-cold` |
| ------ | -------------- | ------: | -----------: | -----------: | -----------: | -----------: |
| local  | neom-landscape |     217 |          146 |           11 |           14 |          243 |
| local  | skin-portrait  |     121 |           64 |           12 |           14 |          168 |
| local  | ice-sky        |      23 |           18 |           14 |           18 |           93 |
| 4g     | neom-landscape |   3,573 |        3,524 |          261 |          433 |          486 |
| 4g     | skin-portrait  |   3,897 |        3,852 |          237 |          408 |          381 |
| 4g     | ice-sky        |     340 |          337 |          215 |          388 |          291 |
| slow4g | neom-landscape |  17,862 |       17,803 |          546 |          699 |          782 |
| slow4g | skin-portrait  |  20,066 |       20,012 |          424 |          576 |          573 |
| slow4g | ice-sky        |     975 |          969 |          330 |          485 |          405 |

### Bytes and decoded memory, 1170 px target

| Source         | Original on the wire | Proxy on the wire | Decoded, `plain` | Decoded, proxy |
| -------------- | -------------------: | ----------------: | ---------------: | -------------: |
| neom-landscape |             3,497 KB |             75 KB |          79.4 MB |         4.1 MB |
| skin-portrait  |             3,956 KB |             51 KB |          33.0 MB |         4.6 MB |
| ice-sky        |               160 KB |             33 KB |           4.8 MB |         3.1 MB |

### What else the numbers show

- **`?meta` costs one round trip, and on a small source that is enough to lose.** On 4g it
  adds 171–175 ms over `proxy-warm` (one 170 ms RTT), and 151–155 ms on slow4g. For ice-sky on
  4g that makes the proxy lose at both sizes: 388 ms against `plain`'s 340 ms at 1170 px. A
  caller-supplied aspect ratio avoids the request.
- **`cacheWidth` fixes memory, not speed.** It decodes neom at 3.9 MB instead of 79.4 MB, but
  downloads the same 3.5 MB, so on a throttled link it is within 3.4% of `plain`.
- **A cold proxy still wins on throttled links.** It is slower than `plain` only on unthrottled
  loopback, where transfer is free: 243 ms against 217 ms for neom.

## Checked and not checked

Checked:

- Every case loaded: 900 of 900, status 200, no timeouts.
- Bytes on the wire are counted at the throttle, per case, from an `x-case` header.
- Decoded size is read from the `ImageInfo` Flutter produced (width × height × 4).
- The proxy URL uses the `micro-image` provider grammar and the `<Image>` ladder (100 px steps,
  1900 px ceiling, capped at intrinsic width).
- The throttle matches its model: curl and Dart's `HttpClient` both fetched the 3.5 MB source over
  `4g` in 3.37 s, against 3.18 s of transfer plus a 170 ms RTT.

Not checked:

- **A phone.** This is a macOS desktop release build on an M2 Max. A phone decodes more slowly,
  which should favour the proxy further, but that is unmeasured.
- **A real network.** The link is simulated: fixed bandwidth and RTT, no loss, no TLS, and one
  warm keep-alive connection shared by every variant. Proxy-to-origin is unthrottled.
- **Quality.** The proxy's WebP at quality 75 is not quality-matched to the original JPEGs.
- **Paint.** The timer stops at decode; the first painted frame follows and is not timed.
- **The stronger baselines.** A source pre-resized by a CDN to the same width, and a hand-built
  proxy URL at a fixed width, were not measured. Against the second, a package cannot be faster:
  it sends the same request. What the package would add is choosing the width automatically.
- **`?meta`.** The proxy has no `?meta` endpoint; the variant fetches a stand-in JSON over the
  same link, so it models a warm, cached meta response only.

## Reproduce

From the repo root, on macOS with Xcode:

```sh
npm ci
npm run build --workspace=apps/cache
CORPUS=<folder holding the three photos> docs/research/2026-12-04-flutter-proxy-spike/harness/setup.sh
docs/research/2026-12-04-flutter-proxy-spike/harness/run.sh docs/research/2026-12-04-flutter-proxy-spike/scratch/run1.jsonl 10
node docs/research/2026-12-04-flutter-proxy-spike/harness/analyze.mjs docs/research/2026-12-04-flutter-proxy-spike/scratch/run1.jsonl
```

`setup.sh` installs Flutter 3.50.1 into `scratch/`, checks its SHA-256, builds the app, and
disables App Nap for the harness bundle (an attempt at the frame stall; it did not fix it, and
is harmless). The run takes about 30 minutes and opens a small
floating window that runs on its own. The photos come from the 2026-12-03 quality-match corpus;
`skin-portrait.jpg` is from Wikimedia Commons.

`raw/run1.jsonl` is this run's output; `raw/summary.md` is `analyze.mjs` over it.

## Feeds

- [ADR 0012](../../adr/0012-flutter-client.md): the decision to ship `packages/micro-image-flutter`.
