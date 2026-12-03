# @micro-image/image

This is an image component for React meant to consume an image proxy, currently supporting two: our own, [@micro-image/proxy-image](https://github.com/veksen/micro-image), and [ipx](https://github.com/unjs/ipx), for the time being. Use a single, high-quality image, this component will only load the appropriate size.

## Install

```bash
npm install @micro-image/image
```

## Usage

```js
import Image from "@micro-image/image";

function YourComponent() {
  return (
    <div>
      <Image src="https://picsum.photos/800/500" width={800} height={500} objectFit="cover" />
    </div>
  );
}
```

Note: The image will always take 100% of the width of the parent, that's intended. If you wish to change that, wrap it in an element with limited width, for example, `<div style={{ width: "400px }}>`.

### Props

`src`: For @micro-image/proxy-image, that's the full URL of the image. For ipx, that's the stored path to your image, within ipx.

`width` and `height`: Used for aspect ratio, must be provided.

`objectFit`: "cover" | "contain" | "none", optional, defaults to "none".

`alt`: optional, defaults to empty string if not provided.

`generatorOptions`: optional, passed through to the provider when it builds each URL.

- `quality`: encoder quality, 1 to 100. Values outside the range are clamped. With the micro-image
  proxy, omit it to let the proxy choose per output format: 75 for JPEG and WebP, 50 for AVIF.
  With imgproxy, omit it to use the server's `IMGPROXY_QUALITY` and `IMGPROXY_FORMAT_QUALITY`.
  With ipx, omit it to use sharp's defaults: 50 for AVIF, 80 for WebP and JPEG.
  Applies to JPEG, WebP and AVIF output; PNG and GIF stay lossless.
- `format`: the format to encode to — `jpg`, `jpeg`, `png`, `webp`, `avif` or `gif`. Omit it to
  keep the source format, or pass `original` to ask for that explicitly. Any other value is
  rejected with a 400. With imgproxy, omitting it lets the server pick AVIF or WebP from the
  browser's `Accept` header (see [imgproxy](#imgproxy)), and `original` does the same. Any other
  value forces that format. With ipx, omitting it does the same through `format_auto` (see
  [ipx](#ipx)).
- `blur`: blur radius. Omit it for no blur. The micro-image proxy rounds it to a whole number
  and clamps it to 1 to 50.

```js
<Image
  src="https://picsum.photos/800/500"
  width={800}
  height={500}
  generatorOptions={{ format: "webp", quality: 60 }}
/>
```

## Provider

A provider component is available. Must be used to set your provider (micro-image or ipx), and the URL to your image proxy.

```js
import Image, { ImageCacheProvider } from "@micro-image/image";

function YourComponent() {
  return (
    <div>
      <Image src="https://picsum.photos/800/500" width={800} height={500} objectFit="cover" />
    </div>
  );
}

function App() {
  return (
    <ImageCacheProvider provider="micro-image" cacheProxyUrl="http://localhost:4000/cache">
      <YourComponent />
    </ImageCacheProvider>
  );
}
```

### imgproxy

`<Image>` leaves the format and quality out of imgproxy URLs, so the server chooses both. Run
imgproxy with these variables to serve AVIF and WebP:

```sh
IMGPROXY_AUTO_AVIF=true
IMGPROXY_AUTO_WEBP=true
IMGPROXY_FORMAT_QUALITY=avif=50
```

Without them, imgproxy keeps the source format: a JPEG source stays JPEG, at `IMGPROXY_QUALITY`
(80 by default). The URLs are unsigned, so the server must run with no `IMGPROXY_KEY` and no
`IMGPROXY_SALT`. A CDN in front of imgproxy has to include `Accept` in its cache key.

### ipx

When you set no `format`, `<Image>` asks ipx for `format_auto`, so ipx serves AVIF, WebP or JPEG
from the browser's `Accept` header and answers with `Vary: Accept`. No ipx setting is needed; this
was checked on ipx 1.3.2, 2.1.2, 3.1.3 and 4.1.0. A CDN in front of ipx has to include `Accept` in
its cache key.

A source whose path ends in `.gif` or `.svg` gets no format, because `format_auto` would turn an
animated GIF into a still and rasterize an SVG. It keeps its source format, as before. For an
animated GIF or an SVG at a URL without that extension, pass `format: "original"`.

`<Image>` sends no quality to ipx, so sharp's defaults apply: 50 for AVIF, 80 for WebP and JPEG.
`docs/research/2026-12-03-ipx-format-quality/` has the measurements behind both choices.

## Limitations

You must know the image width, or at least the aspect ratio you're trying to use. This is intended to avoid [CLS](https://web.dev/cls/), by avoiding the page from jumping when the image loads.

Also, as referenced previously, this component cannot be used without an image proxy, and currently only 2 are supported.
