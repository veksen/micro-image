import { describe, it, expect } from "vitest";
import { generateUrl } from "./ipx";

const URL_BASE = "http://localhost:3000/_ipx";
const SRC = "https://example.com/photos/cat.jpg?v=1";
const SIMPLE_SRC = "https://example.com/cat.jpg";

describe("ipx generateUrl — current behaviour", () => {
  it("includes modifiers that were provided and omits the rest", () => {
    const url = generateUrl({ url: URL_BASE, src: SIMPLE_SRC, width: 300, quality: 75 });

    expect(url).toContain("width_300");
    expect(url).toContain("quality_75");
    expect(url).not.toContain("blur_");
  });

  it("passes the blur radius through, unlike the micro-image provider", () => {
    expect(generateUrl({ url: URL_BASE, src: SIMPLE_SRC, blur: 5 })).toContain("blur_5");
  });

  it("appends the encoded source url after the modifier segment", () => {
    expect(
      generateUrl({ url: URL_BASE, src: SIMPLE_SRC, width: 300 }).endsWith(
        encodeURIComponent(SIMPLE_SRC)
      )
    ).toBe(true);
  });

  it("emits the `_` no-op modifier segment when no transform was requested", () => {
    // ipx answers 400 IPX_MISSING_MODIFIERS on an empty first path segment.
    // An svg source is the one that gets no default modifier.
    const svg = "https://example.com/logo.svg";

    expect(generateUrl({ url: URL_BASE, src: svg })).toBe(
      `${URL_BASE}/_/${encodeURIComponent(svg)}`
    );
  });

  it("encodes modifier values, so a format string cannot inject a second modifier", () => {
    const url = generateUrl({ url: URL_BASE, src: SIMPLE_SRC, format: "webp,width_9000" });

    const [modifiers] = url.slice(`${URL_BASE}/`.length).split("/");

    expect(modifiers).toBe("format_webp%2Cwidth_9000");
    expect(modifiers?.split(",")).toHaveLength(1);
  });

  it("round-trips the source through ipx's decode of the id segment", () => {
    const url = generateUrl({ url: URL_BASE, src: SRC, width: 300 });

    // ipx: [modifiers, ...idSegments] = path.split("/"); id = decode(idSegments.join("/"))
    const [, ...idSegments] = url.slice(`${URL_BASE}/`.length).split("/");
    expect(decodeURIComponent(idSegments.join("/"))).toBe(SRC);
  });
});

describe("default format", () => {
  const modifiers = (src: string, options: { format?: string } = {}) =>
    generateUrl({ url: URL_BASE, src, width: 400, ...options })
      .slice(`${URL_BASE}/`.length)
      .split("/")[0];

  it("asks ipx to negotiate the format when the caller sets none", () => {
    // without format_auto ipx keeps the source format whatever Accept says
    expect(modifiers(SIMPLE_SRC)).toBe("width_400,format_auto");
  });

  it("negotiates for a source with no extension", () => {
    expect(modifiers("https://picsum.photos/id/66/1500/900")).toBe("width_400,format_auto");
  });

  it("sends no format for a gif, which format_auto would turn into a still", () => {
    expect(modifiers("https://example.com/party.gif")).toBe("width_400");
  });

  it("sends no format for an svg, which format_auto would rasterize", () => {
    expect(modifiers("https://example.com/logo.svg")).toBe("width_400");
  });

  it("reads the extension from the path, ignoring case, query and fragment", () => {
    expect(modifiers("https://example.com/PARTY.GIF?v=1#top")).toBe("width_400");
    expect(modifiers("/static/logo.SVG")).toBe("width_400");
    expect(modifiers("https://example.com/photo.jpg?file=a.gif")).toBe("width_400,format_auto");
  });

  it("uses the caller's format instead of any default", () => {
    expect(modifiers("https://example.com/party.gif", { format: "webp" })).toBe(
      "width_400,format_webp"
    );
    expect(modifiers(SIMPLE_SRC, { format: "jpg" })).toBe("width_400,format_jpg");
  });

  it("sends no format for original, so any source keeps its format", () => {
    // ipx rasterizes an svg under format_original; no format keeps it
    expect(modifiers("https://example.com/logo", { format: "original" })).toBe("width_400");
    expect(modifiers(SIMPLE_SRC, { format: "original" })).toBe("width_400");
  });
});

describe("bug ledger", () => {
  it("BUG-28: no image_ modifier should be emitted", () => {
    expect(generateUrl({ url: URL_BASE, src: SIMPLE_SRC, width: 300 })).not.toContain("image_");
  });

  it("BUG-28: modifiers should be only the requested transforms and the default format", () => {
    expect(generateUrl({ url: URL_BASE, src: SIMPLE_SRC, width: 300 })).toBe(
      `${URL_BASE}/width_300,format_auto/${encodeURIComponent(SIMPLE_SRC)}`
    );
  });

  it("BUG-29: the source url should be encoded in the path segment", () => {
    const url = generateUrl({ url: URL_BASE, src: SRC });

    expect(url.endsWith(encodeURIComponent(SRC))).toBe(true);
  });

  it("BUG-29: the source query string does not become the ipx request's own", () => {
    expect(new URL(generateUrl({ url: URL_BASE, src: SRC })).search).toBe("");
  });
});
