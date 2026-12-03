import { IProviderOptions } from "./base";

// ipx implementation
export interface IPXOptions extends IProviderOptions {}

const getKeys = <T extends object>(obj: T) => Object.keys(obj) as Array<keyof T>;

/**
 * The extension of the source's path, lowercased, ignoring any query string or
 * fragment. `undefined` when the last path segment has none.
 */
function sourceExtension(src: string): string | undefined {
  const path = src.split(/[?#]/, 1)[0] ?? "";
  return /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
}

/**
 * The format modifier to send when the caller sets none. ipx only negotiates
 * the output format when the URL carries `format_auto`: it then picks AVIF,
 * WebP or JPEG from the `Accept` header and sends `Vary: Accept`. No server
 * setting does this for a URL without it. Checked on ipx 1.3.2 to 4.1.0.
 *
 * Two kinds of source keep no format, matched by extension, because
 * `format_auto` would damage them. ipx rasterizes an SVG, and serves an
 * animated GIF as a still of its first frame. On ipx 3 and 4, adding
 * `animated` would keep the GIF animated as WebP, but ipx 1 and 2 ignore it
 * and still serve the still. With no format, every version serves the SVG as
 * SVG and the GIF as an animated GIF, as before.
 */
function defaultFormat(src: string): string | undefined {
  const extension = sourceExtension(src);
  return extension === "svg" || extension === "gif" ? undefined : "auto";
}

// ipx parses `/<modifiers>/<id>`: it splits the path on "/", reads the first
// segment as a comma-separated modifier list, and joins the rest back into the
// source id, which it then decodeURIComponent()s. A literal "_" means "no
// modifiers"; an empty first segment is a 400 (IPX_MISSING_MODIFIERS).
// https://github.com/unjs/ipx#image-urls — parseIPXURL() in ipx's src/server.ts.
export function generateUrl(options: IPXOptions) {
  // ipx has no `image` modifier: the source travels in the trailing path
  // segment, not in this list.
  // `original` sends no format, the URL that keeps the source format on ipx 1
  // to 4. `format_original` rasterizes an SVG to JPEG on all four, and so does
  // `format_svg` on ipx 1 to 3.
  const format =
    options.format === undefined
      ? defaultFormat(options.src)
      : options.format === "original"
        ? undefined
        : options.format;

  const ipxOptions = {
    width: options.width,
    format,
    quality: options.quality,
    blur: options.blur,
  };

  const ipxOptionsString =
    getKeys(ipxOptions)
      .filter((key) => ipxOptions[key] !== undefined)
      // Values are encoded too — ipx decodes each one, and it keeps a
      // caller-supplied `format` from smuggling a "," into the modifier list.
      .map((key) => [key, encodeURIComponent(String(ipxOptions[key]))].join("_"))
      .join(",") || "_";

  // Encoded whole, so the source stays one path segment and survives ipx's
  // decode intact — slashes, query string and fragment included.
  return `${options.url}/${ipxOptionsString}/${encodeURIComponent(options.src)}`;
}
