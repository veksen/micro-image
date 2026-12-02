import sharp from "sharp";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  buildServer,
  compress,
  parseCacheOptions,
  negotiateFormat,
  legacyBlurRadius,
  maxBlur,
  maxQuality,
  maxHeight,
  maxWidth,
  resolveResponseMime,
  fallbackMime,
  avifQuality,
  avifEffort,
  avifChromaSubsampling,
} from "./server";
import { MAX_REDIRECTS } from "./upstream-guard";
import { clearCache, setSourceCacheMaxBytes, sourceCacheBytes } from "./cache";
import {
  makeAnimatedWebp,
  makeApng,
  makeJpeg,
  makeLoopingGif,
  makePng,
  makeSharpAnimatedGif,
  pngChunkTypes,
  startOrigin,
  type Origin,
} from "./test-helpers";
import { frameCount } from "./is-animated";

let app: FastifyInstance | undefined;
let origin: Origin | undefined;

beforeEach(() => {
  clearCache();
  setSourceCacheMaxBytes();
});

/**
 * Turns the source cache off, so origin hits count response-cache misses again.
 * Tests about the response-cache key use it: with originals held, a second
 * variant of one source makes no upstream request whatever its key.
 */
function countResponseMisses() {
  setSourceCacheMaxBytes(0);
}

afterEach(async () => {
  await app?.close();
  app = undefined;
  await origin?.close();
  origin = undefined;
});

/**
 * The proxy refuses loopback unless the origin is trusted, and the local origin
 * only has a port once a test starts it. So the app is built on first use,
 * trusting whichever origin that test started.
 */
function server(): FastifyInstance {
  app ??= buildServer({ logger: false, trustedOrigins: origin ? [origin.url] : [] });
  return app;
}

/** Requests /cache for a path served by the local origin. */
function get(query: Record<string, string>) {
  return server().inject({ method: "GET", url: "/cache", query });
}

/** Requests /cache from an app that trusts nothing, as a default deploy does. */
function getUntrusted(query: Record<string, string>) {
  app = buildServer({ logger: false, trustedOrigins: [] });
  return get(query);
}

/**
 * The query string is parsed once and handed to both the cache key and the
 * transform. Their disagreement was the actual defect behind BUG-17, so the
 * parser is worth testing directly rather than only through the route.
 */
describe("parseCacheOptions", () => {
  const IMAGE = "https://example.com/cat.jpg";

  it("returns nothing for a request that asks for nothing", () => {
    expect(parseCacheOptions({ image: IMAGE })).toEqual({
      width: undefined,
      quality: undefined,
      format: undefined,
      blur: undefined,
    });
  });

  it("parses the options a client actually sends", () => {
    expect(
      parseCacheOptions({ image: IMAGE, width: "200", quality: "30", format: "webp" })
    ).toEqual({ width: 200, quality: 30, format: "webp", blur: undefined });
  });

  it("maps the legacy blur boolean onto the radius the proxy has always applied", () => {
    expect(parseCacheOptions({ image: IMAGE, blur: "true" }).blur).toBe(legacyBlurRadius);
    expect(parseCacheOptions({ image: IMAGE, blur: "false" }).blur).toBeUndefined();
  });

  it("keeps a numeric blur radius", () => {
    expect(parseCacheOptions({ image: IMAGE, blur: "5" }).blur).toBe(5);
  });

  it("treats unusable numbers as absent so they cannot mint their own cache entry", () => {
    // `?width=` is Number("") === 0, and `?width=abc` is NaN. Neither resizes
    // anything, so neither may key differently from omitting width entirely.
    for (const width of ["", "abc", "0", "-5"]) {
      expect(parseCacheOptions({ image: IMAGE, width }).width, `width=${width}`).toBeUndefined();
    }
  });

  it("rounds width to the integer sharp's resize needs", () => {
    expect(parseCacheOptions({ image: IMAGE, width: "10.5" }).width).toBe(11);
    expect(parseCacheOptions({ image: IMAGE, width: "200.4" }).width).toBe(200);
    // positive but below one still asks for an image, so it gets the smallest
    expect(parseCacheOptions({ image: IMAGE, width: "0.2" }).width).toBe(1);
  });

  it("clamps width, quality and blur to their ranges instead of refusing them", () => {
    expect(parseCacheOptions({ image: IMAGE, width: "1e9" }).width).toBe(maxWidth);
    expect(parseCacheOptions({ image: IMAGE, quality: "500" }).quality).toBe(maxQuality);
    expect(parseCacheOptions({ image: IMAGE, blur: "1000" }).blur).toBe(maxBlur);
    expect(parseCacheOptions({ image: IMAGE, blur: "0.3" }).blur).toBe(1);
    expect(parseCacheOptions({ image: IMAGE, blur: "4.6" }).blur).toBe(5);
  });

  it("treats non-numeric and non-positive values as absent for every numeric option", () => {
    for (const value of ["", "abc", "0", "-5", "Infinity", "NaN"]) {
      expect(
        parseCacheOptions({ image: IMAGE, width: value, quality: value, blur: value })
      ).toEqual({ width: undefined, quality: undefined, format: undefined, blur: undefined });
    }
  });

  it("treats an empty format as absent", () => {
    expect(parseCacheOptions({ image: IMAGE, format: "" }).format).toBeUndefined();
  });
});

describe("resolveResponseMime", () => {
  it("relays a well-formed image type", () => {
    expect(resolveResponseMime("image/jpeg")).toBe("image/jpeg");
    expect(resolveResponseMime("image/svg+xml")).toBe("image/svg+xml");
    expect(resolveResponseMime("image/avif")).toBe("image/avif");
  });

  it("drops parameters, which are meaningless on an image", () => {
    expect(resolveResponseMime("image/jpeg; charset=binary")).toBe("image/jpeg");
  });

  it("normalises case and surrounding whitespace", () => {
    expect(resolveResponseMime("  IMAGE/JPEG  ")).toBe("image/jpeg");
  });

  it("refuses a missing type rather than emitting undefined", () => {
    expect(resolveResponseMime(undefined)).toBe(fallbackMime);
    expect(resolveResponseMime("")).toBe(fallbackMime);
  });

  it("refuses anything that is not an image type", () => {
    expect(resolveResponseMime("text/html; charset=utf-8")).toBe(fallbackMime);
    expect(resolveResponseMime("application/javascript")).toBe(fallbackMime);
    expect(resolveResponseMime("not a mime at all")).toBe(fallbackMime);
    expect(resolveResponseMime("image/")).toBe(fallbackMime);
  });

  it("refuses a type carrying a header injection attempt", () => {
    expect(resolveResponseMime("image/jpeg\r\nX-Injected: 1")).toBe(fallbackMime);
  });
});

describe("GET / — health", () => {
  it("returns the hello payload", async () => {
    const res = await server().inject({ method: "GET", url: "/" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ hello: "world" });
  });
});

describe("GET /cache — happy path", () => {
  it("compresses a jpeg and returns fewer bytes than the origin", async () => {
    // quality 80 avoids the BUG-18 false-positive band, so this exercises the
    // path where compression actually runs
    const jpeg = await makeJpeg({ width: 800, height: 600, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "200" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("image/jpeg");
    expect(res.rawPayload.byteLength).toBeLessThan(jpeg.byteLength);
  });

  it("resizes down to the requested width", async () => {
    const jpeg = await makeJpeg({ width: 800, height: 600, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "200" });
    const sharp = (await import("sharp")).default;

    expect((await sharp(res.rawPayload).metadata()).width).toBe(200);
  });

  it("does not enlarge beyond the source width", async () => {
    const jpeg = await makeJpeg({ width: 100, height: 100, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "900" });
    const sharp = (await import("sharp")).default;

    expect((await sharp(res.rawPayload).metadata()).width).toBe(100);
  });

  it("keeps the original when compression would make it bigger", async () => {
    const png = await makePng({ width: 40, height: 40, content: "flat" });
    origin = await startOrigin({ "/flat.png": { body: png, contentType: "image/png" } });

    const res = await get({ image: `${origin.url}/flat.png` });

    expect(res.rawPayload.byteLength).toBeLessThanOrEqual(png.byteLength);
  });

  it("encodes png output with adaptive filtering", async () => {
    const png = await makePng({ width: 400, height: 300 });
    origin = await startOrigin({ "/cat.png": { body: png, contentType: "image/png" } });

    const res = await get({ image: `${origin.url}/cat.png`, width: "200" });

    // Rebuilt rather than reusing `compress`, so the test does not assert the
    // code under test against itself. Without the option the bytes differ.
    const sharp = (await import("sharp")).default;
    const resized = sharp(png).resize({ width: 200, withoutEnlargement: true });
    const expected = await resized.clone().png({ adaptiveFiltering: true }).toBuffer();
    const unfiltered = await resized.clone().png().toBuffer();

    expect(Buffer.compare(expected, unfiltered)).not.toBe(0);
    expect(Buffer.compare(res.rawPayload, expected)).toBe(0);
  });

  it("encodes jpeg with mozjpeg but without its scan optimisation", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "200" });

    // Rebuilt rather than reusing `compress`, as in the png test above.
    const sharp = (await import("sharp")).default;
    const resized = sharp(jpeg).resize({ width: 200, withoutEnlargement: true });
    const expected = await resized
      .clone()
      .jpeg({ mozjpeg: true, optimiseScans: false, quality: 75 })
      .toBuffer();
    const optimised = await resized.clone().jpeg({ mozjpeg: true, quality: 75 }).toBuffer();

    expect(Buffer.compare(expected, optimised)).not.toBe(0);
    expect(Buffer.compare(res.rawPayload, expected)).toBe(0);
  });

  it("serves the second request for the same key from memory", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    await get({ image: `${origin.url}/cat.jpg`, width: "200" });
    await get({ image: `${origin.url}/cat.jpg`, width: "200" });

    expect(origin.hits["/cat.jpg"]).toBe(1);
  });

  it("treats a different width as a different cache key", async () => {
    countResponseMisses();
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    await get({ image: `${origin.url}/cat.jpg`, width: "200" });
    await get({ image: `${origin.url}/cat.jpg`, width: "300" });

    expect(origin.hits["/cat.jpg"]).toBe(2);
  });

  it("returns an animated gif untouched", async () => {
    const gif = makeLoopingGif({ frames: 3 });
    origin = await startOrigin({ "/anim.gif": { body: gif, contentType: "image/gif" } });

    const res = await get({ image: `${origin.url}/anim.gif`, width: "100" });

    expect(Buffer.compare(res.rawPayload, gif)).toBe(0);
  });
});

describe("GET /cache — transform parameters [BUG-3, BUG-4, BUG-2]", () => {
  it("keys on ?quality= and applies it", async () => {
    countResponseMisses();
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const a = await get({ image: `${origin.url}/cat.jpg`, width: "200", quality: "30" });
    const b = await get({ image: `${origin.url}/cat.jpg`, width: "200", quality: "90" });

    expect(origin.hits["/cat.jpg"]).toBe(2);
    expect(Buffer.compare(a.rawPayload, b.rawPayload)).not.toBe(0);
  });

  it("distinguishes blur radii rather than reading a flag", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const five = await get({ image: `${origin.url}/cat.jpg`, width: "200", blur: "5" });
    const forty = await get({ image: `${origin.url}/cat.jpg`, width: "200", blur: "40" });

    expect(Buffer.compare(five.rawPayload, forty.rawPayload)).not.toBe(0);
  });

  it("still honours the legacy blur=true the published client sends", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const legacy = await get({ image: `${origin.url}/cat.jpg`, width: "200", blur: "true" });
    const explicit = await get({ image: `${origin.url}/cat.jpg`, width: "200", blur: "10" });

    // blur=true has always meant radius 10, so it must keep meaning that
    expect(Buffer.compare(legacy.rawPayload, explicit.rawPayload)).toBe(0);
  });

  it("rejects a format it cannot encode, before fetching anything", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, format: "bmp" });

    expect(res.statusCode).toBe(400);
    expect(origin.hits["/cat.jpg"]).toBeUndefined();
  });

  it("treats format=original as an explicit request for the source format", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "original" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("image/jpeg");
  });

  it("serves a converted image from cache with the converted mime", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "webp" });
    const hit = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "webp" });

    // the cache record stores the output mime, not the upstream one, or the
    // second caller gets webp bytes labelled image/jpeg
    expect(origin.hits["/cat.jpg"]).toBe(1);
    expect(hit.headers["content-type"]).toContain("image/webp");
  });

  it("does not fall back to the smaller original when a format was requested", async () => {
    // a tiny flat png converts to a webp that is larger than the source, which
    // is exactly when getSmallestImage would have handed back png bytes
    const png = await makePng({ width: 40, height: 40, content: "flat" });
    origin = await startOrigin({ "/flat.png": { body: png, contentType: "image/png" } });

    const res = await get({ image: `${origin.url}/flat.png`, format: "webp" });
    const sharp = (await import("sharp")).default;

    expect(res.headers["content-type"]).toContain("image/webp");
    expect((await sharp(res.rawPayload).metadata()).format).toBe("webp");
  });
});

/**
 * AVIF output (#55).
 *
 * `metadata().format` reports `"heif"` for an AVIF file, not `"avif"`: AVIF is
 * an AV1-coded HEIF, and sharp reports the container. `compression: "av1"` is
 * what actually distinguishes it from a HEVC-coded HEIC, so that is what these
 * assertions read.
 */
describe("GET /cache — AVIF output", () => {
  const photo = () => makeJpeg({ width: 400, height: 300, quality: 80 });

  it("returns an avif for ?format=avif", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "avif" });
    const sharp = (await import("sharp")).default;
    const meta = await sharp(res.rawPayload).metadata();

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("image/avif");
    expect(meta.format).toBe("heif");
    expect(meta.compression).toBe("av1");
  });

  it("encodes at quality 50, effort 3, 4:2:0 when the request asks for no quality", async () => {
    const jpeg = await photo();
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "avif" });

    // Byte-compared against the settings this pins rather than asserted loosely.
    // The alternatives are not merely worse: quality 75 is LARGER than the jpeg
    // the proxy would otherwise have served, and effort 2 is larger than
    // effort 3. A size assertion would pass on any of them.
    //
    // The pipeline is rebuilt here rather than reusing `compress`, so the test
    // does not assert the code under test against itself. That makes it a
    // deliberate copy of `compress`'s resize step: if a stage is ever added
    // there, add it here too or this stops meaning what it claims. The
    // toBe() assertions below are what pin the constants themselves, since
    // `expected` is built from them and would otherwise follow them anywhere.
    const sharp = (await import("sharp")).default;
    const expected = await sharp(jpeg)
      .resize({ width: 200, withoutEnlargement: true })
      .avif({ quality: avifQuality, effort: avifEffort, chromaSubsampling: avifChromaSubsampling })
      .toBuffer();

    expect(avifQuality).toBe(50);
    expect(avifEffort).toBe(3);
    expect(avifChromaSubsampling).toBe("4:2:0");
    expect(Buffer.compare(res.rawPayload, expected)).toBe(0);
  });

  it("lets an explicit ?quality= override the avif default", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const asked = await get({
      image: `${origin.url}/cat.jpg`,
      width: "200",
      format: "avif",
      quality: "90",
    });
    const defaulted = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "avif" });

    expect(Buffer.compare(asked.rawPayload, defaulted.rawPayload)).not.toBe(0);
  });

  it("does not share a cache entry with another requested format", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const avif = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "avif" });
    const webp = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "webp" });

    // the second request must not be answered with the first's bytes under its
    // own mime, which is what a format-blind key would have done
    expect(avif.headers["content-type"]).toContain("image/avif");
    expect(webp.headers["content-type"]).toContain("image/webp");
    expect(Buffer.compare(avif.rawPayload, webp.rawPayload)).not.toBe(0);
  });

  it("lists avif among the formats it will encode", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, format: "bmp" });

    expect(res.statusCode).toBe(400);
    expect(res.json().supported).toContain("avif");
  });
});

/**
 * The `Accept` headers engines actually send for an `<img>`, from engine source
 * (`docs/research/image-format-coverage.md` §10).
 */
const acceptHeaders = {
  chromium: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
  firefox: "image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5",
  safari:
    "image/webp,image/avif,image/heic,image/heic-sequence,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5",
  safariLockdown: "image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5",
};

describe("negotiateFormat", () => {
  it("picks avif for every engine that names it", () => {
    expect(negotiateFormat(acceptHeaders.chromium)).toBe("avif");
    expect(negotiateFormat(acceptHeaders.firefox)).toBe("avif");
    // Safari lists webp first, but both are q=1, and order within a q is not a
    // preference RFC 9110 recognises.
    expect(negotiateFormat(acceptHeaders.safari)).toBe("avif");
  });

  it("falls back to webp for Safari in Lockdown Mode", () => {
    expect(negotiateFormat(acceptHeaders.safariLockdown)).toBe("webp");
  });

  it("does not read a wildcard as a request for a modern format", () => {
    expect(negotiateFormat("*/*")).toBeUndefined();
    expect(negotiateFormat("image/*")).toBeUndefined();
    expect(negotiateFormat(undefined)).toBeUndefined();
    expect(negotiateFormat("")).toBeUndefined();
  });

  it("honours q values", () => {
    expect(negotiateFormat("image/avif;q=0.5,image/webp")).toBe("webp");
    expect(negotiateFormat("image/avif;q=0,image/webp;q=0.1")).toBe("webp");
    expect(negotiateFormat("image/avif;q=0")).toBeUndefined();
  });

  it("tolerates case, whitespace and other parameters", () => {
    expect(negotiateFormat(" Image/AVIF ; Q=0.9 , image/webp;q=0.8")).toBe("avif");
    expect(negotiateFormat("image/webp;foo=bar")).toBe("webp");
  });

  it("ignores an entry whose q is malformed", () => {
    expect(negotiateFormat("image/avif;q=2,image/webp")).toBe("webp");
    expect(negotiateFormat("image/avif;q=high")).toBeUndefined();
  });

  it("does not match a type that merely contains a negotiable one", () => {
    expect(negotiateFormat("image/avif-sequence,image/webpx")).toBeUndefined();
  });
});

describe("GET /cache — Accept negotiation (ADR 0004)", () => {
  const photo = () => makeJpeg({ width: 400, height: 300, quality: 80 });

  function getAccepting(query: Record<string, string>, accept: string) {
    return server().inject({ method: "GET", url: "/cache", query, headers: { accept } });
  }

  it("serves avif to a browser that names it", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const res = await getAccepting(
      { image: `${origin.url}/cat.jpg`, width: "200" },
      acceptHeaders.chromium
    );

    expect(res.headers["content-type"]).toBe("image/avif");
    expect(res.headers.vary).toBe("Accept");
  });

  it("serves webp to a browser that names only webp", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const res = await getAccepting(
      { image: `${origin.url}/cat.jpg`, width: "200" },
      acceptHeaders.safariLockdown
    );

    expect(res.headers["content-type"]).toBe("image/webp");
    expect(res.headers.vary).toBe("Accept");
  });

  it("keeps the source format for a client that names neither, and still varies", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const res = await getAccepting({ image: `${origin.url}/cat.jpg`, width: "200" }, "*/*");

    expect(res.headers["content-type"]).toBe("image/jpeg");
    // the same url serves avif to Chrome, so a shared cache must key on Accept
    // here too, or this jpeg would be handed to Chrome and vice versa
    expect(res.headers.vary).toBe("Accept");
  });

  it("does not vary when the request named its format", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });

    const explicit = await getAccepting(
      { image: `${origin.url}/cat.jpg`, width: "200", format: "webp" },
      acceptHeaders.chromium
    );
    const original = await getAccepting(
      { image: `${origin.url}/cat.jpg`, width: "200", format: "original" },
      acceptHeaders.chromium
    );

    expect(explicit.headers["content-type"]).toBe("image/webp");
    expect(explicit.headers.vary).toBeUndefined();
    expect(original.headers["content-type"]).toBe("image/jpeg");
    expect(original.headers.vary).toBeUndefined();
  });

  it("keeps each negotiated format in its own cache entry", async () => {
    countResponseMisses();
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });
    const query = { image: `${origin.url}/cat.jpg`, width: "200" };

    const avif = await getAccepting(query, acceptHeaders.chromium);
    const webp = await getAccepting(query, acceptHeaders.safariLockdown);
    const jpeg = await getAccepting(query, "*/*");
    const avifHit = await getAccepting(query, acceptHeaders.firefox);

    expect([avif, webp, jpeg, avifHit].map((res) => res.headers["content-type"])).toEqual([
      "image/avif",
      "image/webp",
      "image/jpeg",
      "image/avif",
    ]);
    expect(Buffer.compare(avifHit.rawPayload, avif.rawPayload)).toBe(0);
    expect(origin.hits["/cat.jpg"]).toBe(3);
  });

  it("does not coalesce concurrent requests that negotiate different formats", async () => {
    origin = await startOrigin({
      "/cat.jpg": { body: await photo(), contentType: "image/jpeg", delayMs: 50 },
    });
    const query = { image: `${origin.url}/cat.jpg`, width: "200" };

    // in flight together, so a format-blind coalescer key would hand all three
    // the first one's bytes. The download is shared; the transforms are not.
    const [avif, webp, jpeg] = await Promise.all([
      getAccepting(query, acceptHeaders.chromium),
      getAccepting(query, acceptHeaders.safariLockdown),
      getAccepting(query, "*/*"),
    ]);

    expect(avif.headers["content-type"]).toBe("image/avif");
    expect(webp.headers["content-type"]).toBe("image/webp");
    expect(jpeg.headers["content-type"]).toBe("image/jpeg");
    expect(origin.hits["/cat.jpg"]).toBe(1);
  });

  it("varies on a cache hit as well as a miss", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: await photo(), contentType: "image/jpeg" } });
    const query = { image: `${origin.url}/cat.jpg`, width: "200" };

    await getAccepting(query, acceptHeaders.chromium);
    const hit = await getAccepting(query, acceptHeaders.chromium);

    expect(origin.hits["/cat.jpg"]).toBe(1);
    expect(hit.headers.vary).toBe("Accept");
  });

  it("still relays an animation untouched to a browser that accepts avif", async () => {
    const gif = makeLoopingGif({ frames: 3 });
    origin = await startOrigin({ "/anim.gif": { body: gif, contentType: "image/gif" } });

    const res = await getAccepting({ image: `${origin.url}/anim.gif` }, acceptHeaders.chromium);

    expect(res.headers["content-type"]).toBe("image/gif");
    expect(Buffer.compare(res.rawPayload, gif)).toBe(0);
  });
});

describe("GET /cache — animation handling, end to end [BUG-18, #52]", () => {
  it("processes a quality-100 jpeg rather than short-circuiting on it", async () => {
    const jpeg = await makeJpeg({ width: 800, height: 600, quality: 100 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "100" });

    // previously isAnimatedGif said yes, and the route returned the full
    // original uncompressed under a cache key claiming it was 100px wide
    expect(Buffer.compare(res.rawPayload, jpeg)).not.toBe(0);
  });

  it("still returns a real animated gif untouched", async () => {
    const gif = await makeSharpAnimatedGif({ frames: 5 });
    origin = await startOrigin({ "/loop.gif": { body: gif, contentType: "image/gif" } });

    const res = await get({ image: `${origin.url}/loop.gif`, width: "2" });

    expect(res.statusCode).toBe(200);
    expect(Buffer.compare(res.rawPayload, gif)).toBe(0);
  });

  /**
   * #52. The frame count is what has to be asserted, not just byte equality: a
   * flattened animation is a perfectly valid file of the same format, so a test
   * that only checks the status code or the mime cannot see the loss. Requesting
   * a width is load-bearing — without one there is nothing to resize and the
   * route would pass the bytes through for the wrong reason.
   */
  it("keeps every frame of a looping animated gif", async () => {
    const gif = makeLoopingGif({ frames: 3 });
    origin = await startOrigin({ "/loop.gif": { body: gif, contentType: "image/gif" } });

    const res = await get({ image: `${origin.url}/loop.gif`, width: "2" });

    expect(res.statusCode).toBe(200);
    expect(await frameCount(res.rawPayload)).toBe(3);
  });

  it("keeps every frame of an animated webp", async () => {
    const webp = await makeAnimatedWebp({ frames: 5 });
    origin = await startOrigin({ "/loop.webp": { body: webp, contentType: "image/webp" } });

    const res = await get({ image: `${origin.url}/loop.webp`, width: "8" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("image/webp");
    expect(await frameCount(res.rawPayload)).toBe(5);
    expect(Buffer.compare(res.rawPayload, webp)).toBe(0);
  });

  it("keeps every frame when a format conversion was requested", async () => {
    // Transcoding an animation to a format that can hold it is ADR 0010 rule 3,
    // still proposed and dependent on a resource ceiling that does not exist
    // yet. This pins what ships in the meantime rather than endorsing it:
    // preserving the frames outranks honouring ?format=, because the reverse
    // silently destroys the image.
    const gif = await makeSharpAnimatedGif({ frames: 4 });
    origin = await startOrigin({ "/loop.gif": { body: gif, contentType: "image/gif" } });

    const res = await get({ image: `${origin.url}/loop.gif`, width: "8", format: "webp" });

    expect(res.statusCode).toBe(200);
    expect(await frameCount(res.rawPayload)).toBe(4);
  });

  it("still resizes a single-frame gif", async () => {
    const gif = await makeSharpAnimatedGif({ frames: 1, width: 64, height: 64 });
    origin = await startOrigin({ "/still.gif": { body: gif, contentType: "image/gif" } });

    const res = await get({ image: `${origin.url}/still.gif`, width: "16" });

    const sharp = (await import("sharp")).default;
    expect((await sharp(res.rawPayload).metadata()).width).toBe(16);
  });

  it("still resizes a single-frame webp", async () => {
    const webp = await makeAnimatedWebp({ frames: 1, width: 64, height: 64 });
    origin = await startOrigin({ "/still.webp": { body: webp, contentType: "image/webp" } });

    const res = await get({ image: `${origin.url}/still.webp`, width: "16" });

    const sharp = (await import("sharp")).default;
    expect((await sharp(res.rawPayload).metadata()).width).toBe(16);
  });

  /**
   * APNG (#53). It arrives labelled `image/png` because it *is* a PNG, so it
   * passes `isSupported()` and reaches the transform like any still image.
   *
   * Passthrough is the fix rather than a stopgap: libvips cannot decode or
   * encode APNG, so there is nothing to resize it with and nothing to transcode
   * it to. ADR 0010 records that as deliberate.
   */
  it("keeps every frame of an apng", async () => {
    const apng = makeApng({ frames: 12 });
    origin = await startOrigin({ "/loop.png": { body: apng, contentType: "image/png" } });

    const res = await get({ image: `${origin.url}/loop.png`, width: "4" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("image/png");
    expect(await frameCount(res.rawPayload)).toBe(12);
    expect(Buffer.compare(res.rawPayload, apng)).toBe(0);
  });

  it("keeps the apng animation chunks intact on the wire", async () => {
    // frameCount reads the acTL, so asserting it alone would pass on a file that
    // kept the acTL and lost every fdAT. These are the chunks that carry the
    // frames (§11.3.6.2, §11.3.6.3).
    const apng = makeApng({ frames: 12 });
    origin = await startOrigin({ "/loop.png": { body: apng, contentType: "image/png" } });

    const res = await get({ image: `${origin.url}/loop.png`, width: "4" });
    const types = pngChunkTypes(res.rawPayload);
    const count = (type: string) => types.filter((each) => each === type).length;

    expect(count("acTL")).toBe(1);
    expect(count("fcTL")).toBe(12);
    expect(count("fdAT")).toBe(11);
  });

  it("costs one origin fetch however many times an apng is requested", async () => {
    const apng = makeApng({ frames: 12 });
    origin = await startOrigin({ "/loop.png": { body: apng, contentType: "image/png" } });

    await get({ image: `${origin.url}/loop.png`, width: "4" });
    const hit = await get({ image: `${origin.url}/loop.png`, width: "4" });

    expect(origin.hits["/loop.png"]).toBe(1);
    expect(Buffer.compare(hit.rawPayload, apng)).toBe(0);
  });

  it("still resizes a still png", async () => {
    // the guard must not widen into "every png is passed through"
    const png = makeApng({ frames: 12, size: 64, animationControl: false });
    origin = await startOrigin({ "/still.png": { body: png, contentType: "image/png" } });

    const res = await get({ image: `${origin.url}/still.png`, width: "16" });

    const sharp = (await import("sharp")).default;
    expect((await sharp(res.rawPayload).metadata()).width).toBe(16);
  });

  /**
   * Why the guard has to sit upstream of `compress()` rather than inside it.
   *
   * This is the loss the route now avoids, asserted against the transform
   * directly. It is not a claim about what the proxy returns — the tests above
   * cover that — but about why the transform can never be handed an APNG.
   */
  it("documents that the transform itself still flattens an apng", async () => {
    const apng = makeApng({ frames: 12 });

    const flattened = await compress(apng, { contentType: "image/png", width: 4 });

    expect(await frameCount(flattened)).toBe(1);
    expect(flattened.indexOf("acTL", 0, "ascii")).toBe(-1);
  });
});

/**
 * Undecodable bytes that reach sharp.
 *
 * Before BUG-18 was fixed, the choice of bytes mattered here: an ASCII string
 * like "not an image at all" was swallowed by the animated-gif false positive
 * (byte 13 lands on 'a', 0x61, which shares a bit with the 0x21 mask) and handed
 * straight back with a 200, never reaching sharp. Only an all-zero buffer got
 * through. The probe now asks the decoder instead of reading offsets, and a
 * payload the decoder rejects is reported as not animated, so any undecodable
 * payload reaches sharp.
 */
const UNDECODABLE = Buffer.alloc(64);

describe("GET /cache — source cache", () => {
  const widthOf = async (body: Buffer) => (await sharp(body).metadata()).width;

  it("serves a second width from the held original", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const a = await get({ image: `${origin.url}/cat.jpg`, width: "200" });
    const b = await get({ image: `${origin.url}/cat.jpg`, width: "300" });

    expect(origin.hits["/cat.jpg"]).toBe(1);
    expect(await widthOf(a.rawPayload)).toBe(200);
    expect(await widthOf(b.rawPayload)).toBe(300);
  });

  it("shares one download between concurrent misses for different widths", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({
      "/cat.jpg": { body: jpeg, contentType: "image/jpeg", delayMs: 50 },
    });

    const [a, b] = await Promise.all([
      get({ image: `${origin.url}/cat.jpg`, width: "200" }),
      get({ image: `${origin.url}/cat.jpg`, width: "300" }),
    ]);

    expect(origin.hits["/cat.jpg"]).toBe(1);
    expect(await widthOf(a.rawPayload)).toBe(200);
    expect(await widthOf(b.rawPayload)).toBe(300);
  });

  it("downloads per variant when its budget is 0", async () => {
    setSourceCacheMaxBytes(0);
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    await get({ image: `${origin.url}/cat.jpg`, width: "200" });
    await get({ image: `${origin.url}/cat.jpg`, width: "300" });

    expect(origin.hits["/cat.jpg"]).toBe(2);
    expect(sourceCacheBytes()).toBe(0);
  });

  it("does not hold an original larger than its budget", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    setSourceCacheMaxBytes(jpeg.byteLength - 1);
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    await get({ image: `${origin.url}/cat.jpg`, width: "200" });
    await get({ image: `${origin.url}/cat.jpg`, width: "300" });

    expect(origin.hits["/cat.jpg"]).toBe(2);
  });

  it("does not hold a failed fetch", async () => {
    origin = await startOrigin({ "/cat.jpg": { body: "nope", status: 500 } });

    const a = await get({ image: `${origin.url}/cat.jpg`, width: "200" });
    const b = await get({ image: `${origin.url}/cat.jpg`, width: "300" });

    expect(a.statusCode).toBe(b.statusCode);
    expect(a.statusCode).toBeGreaterThanOrEqual(500);
    expect(origin.hits["/cat.jpg"]).toBe(2);
    expect(sourceCacheBytes()).toBe(0);
  });
});

describe("GET /cache — parameter limits", () => {
  it("resizes a fractional width instead of caching the original under it", async () => {
    countResponseMisses();
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const fractional = await get({ image: `${origin.url}/cat.jpg`, width: "10.5" });
    await get({ image: `${origin.url}/cat.jpg`, width: "11" });

    expect((await sharp(fractional.rawPayload).metadata()).width).toBe(11);
    // one entry for both spellings
    expect(origin.hits["/cat.jpg"]).toBe(1);
  });

  it("serves an over-the-cap blur from the capped entry", async () => {
    countResponseMisses();
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const capped = await get({
      image: `${origin.url}/cat.jpg`,
      width: "200",
      blur: String(maxBlur),
    });
    const huge = await get({ image: `${origin.url}/cat.jpg`, width: "200", blur: "1000" });

    expect(huge.statusCode).toBe(200);
    expect(Buffer.compare(huge.rawPayload, capped.rawPayload)).toBe(0);
    expect(origin.hits["/cat.jpg"]).toBe(1);
  });

  it("fits every output inside the size box, with or without a width", async () => {
    countResponseMisses();
    const tall = await makeJpeg({ width: 100, height: 5000, quality: 80 });
    origin = await startOrigin({ "/tall.jpg": { body: tall, contentType: "image/jpeg" } });

    const widthed = await get({ image: `${origin.url}/tall.jpg`, width: String(maxWidth) });
    const bare = await get({ image: `${origin.url}/tall.jpg` });

    for (const res of [widthed, bare]) {
      expect((await sharp(res.rawPayload).metadata()).height).toBe(maxHeight);
    }
  });
});

describe("GET /cache — error handling [BUG-26]", () => {
  it("falls back to the original bytes when sharp cannot decode the payload", async () => {
    origin = await startOrigin({
      "/broken.png": { body: UNDECODABLE, contentType: "image/png" },
    });

    const res = await get({ image: `${origin.url}/broken.png`, width: "100" });

    expect(res.statusCode).toBe(200);
    expect(Buffer.compare(res.rawPayload, UNDECODABLE)).toBe(0);
    expect(res.headers["content-type"]).toContain("image/png");
  });

  it("caches the fallback so a bad image does not re-fetch on every request", async () => {
    origin = await startOrigin({
      "/broken.png": { body: UNDECODABLE, contentType: "image/png" },
    });

    await get({ image: `${origin.url}/broken.png`, width: "100" });
    await get({ image: `${origin.url}/broken.png`, width: "100" });

    // the inputs are unchanged, so the retry would fail identically; re-fetching
    // it every time is the amplification this issue exists to remove
    expect(origin.hits["/broken.png"]).toBe(1);
  });

  it("falls back for undecodable ascii payloads too [BUG-18]", async () => {
    origin = await startOrigin({
      "/broken.png": { body: Buffer.from("not an image at all"), contentType: "image/png" },
    });

    const res = await get({ image: `${origin.url}/broken.png`, width: "100" });

    // the same 200 the gif false positive used to produce, reached deliberately
    // this time: the probe is never consulted, sharp fails, and the fallback runs
    expect(res.statusCode).toBe(200);
    expect(res.rawPayload.toString()).toBe("not an image at all");
  });

  it("reports an unreachable origin as a bad gateway, not an internal error", async () => {
    // trusted, so the address check lets it through to a port nothing listens on
    app = buildServer({ logger: false, trustedOrigins: ["http://127.0.0.1:1"] });
    const res = await get({ image: "http://127.0.0.1:1/nope.jpg" });

    // failing to reach upstream is not a fault of this proxy
    expect(res.statusCode).toBe(502);
  });
});

describe("GET /cache — SSRF [BUG-25]", () => {
  const secret = "INTERNAL-ONLY-PAYLOAD";

  it("refuses a hostname that resolves to loopback", async () => {
    origin = await startOrigin({ "/internal": { body: secret, contentType: "text/plain" } });
    const { port } = new URL(origin.url);

    const res = await getUntrusted({ image: `http://localhost:${port}/internal` });

    expect(res.statusCode).toBe(403);
    // the resolved address is logged, never echoed
    expect(res.json()).toEqual({
      error: "image URL resolves to a destination that is not allowed",
    });
    expect(origin.totalHits()).toBe(0);
  });

  it("refuses the cloud metadata address before connecting", async () => {
    const res = await getUntrusted({ image: "http://169.254.169.254/latest/meta-data/" });

    expect(res.statusCode).toBe(403);
    // the literal check's message, not the connect-time one
    expect(res.json()).toEqual({ error: "169.254.169.254 is not an allowed destination" });
  });

  it.each([
    ["IPv4-mapped IPv6", "http://[::ffff:127.0.0.1]/"],
    ["IPv6 loopback", "http://[::1]/"],
    ["hex shorthand", "http://0x7f.1/"],
    ["decimal shorthand", "http://2130706433/"],
    ["private range", "http://10.0.0.1/"],
  ])("refuses a %s literal", async (_, image) => {
    const res = await getUntrusted({ image });

    expect(res.statusCode).toBe(403);
  });

  it.each([
    ["file scheme", { image: "file:///etc/passwd" }],
    ["data scheme", { image: "data:image/png;base64,iVBORw0KGgo=" }],
    ["relative path", { image: "/etc/passwd" }],
    ["empty string", { image: "" }],
    ["missing image", {}],
  ])("refuses a %s with a 400", async (_, query: Record<string, string>) => {
    const res = await getUntrusted(query);

    expect(res.statusCode).toBe(400);
  });

  it("refuses a redirect from a trusted origin into an untrusted one", async () => {
    const internal = await startOrigin({
      "/internal": { body: secret, contentType: "text/plain" },
    });
    origin = await startOrigin({
      "/hop": { body: "", status: 302, headers: { location: `${internal.url}/internal` } },
    });

    const res = await get({ image: `${origin.url}/hop` }).finally(() => internal.close());

    expect(res.statusCode).toBe(403);
    expect(origin.hits["/hop"]).toBe(1);
    // same host, different port: trust is per origin, not per host
    expect(internal.totalHits()).toBe(0);
  });

  it("follows a relative redirect within a trusted origin", async () => {
    const jpeg = await makeJpeg({ width: 100, height: 100, quality: 80 });
    origin = await startOrigin({
      "/old.jpg": { body: "", status: 301, headers: { location: "/new.jpg" } },
      "/new.jpg": { body: jpeg, contentType: "image/jpeg" },
    });

    const res = await get({ image: `${origin.url}/old.jpg` });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
  });

  it("reports a redirect to a non-http scheme as the upstream's fault", async () => {
    origin = await startOrigin({
      "/hop": { body: "", status: 302, headers: { location: "file:///etc/passwd" } },
    });

    const res = await get({ image: `${origin.url}/hop` });

    expect(res.statusCode).toBe(502);
  });

  it("applies one timeout to the whole redirect chain, not one per hop", async () => {
    const jpeg = await makeJpeg({ width: 100, height: 100, quality: 80 });
    origin = await startOrigin({
      "/a": { body: "", status: 302, headers: { location: "/b" }, delayMs: 150 },
      "/b": { body: "", status: 302, headers: { location: "/c.jpg" }, delayMs: 150 },
      "/c.jpg": { body: jpeg, contentType: "image/jpeg", delayMs: 150 },
    });

    // every hop fits inside 250ms, the chain does not
    app = buildServer({ logger: false, trustedOrigins: [origin.url], upstreamTimeoutMs: 250 });
    const res = await get({ image: `${origin.url}/a` });

    expect(res.statusCode).toBe(504);
  });

  it(`gives up after ${MAX_REDIRECTS} redirects`, async () => {
    origin = await startOrigin({
      "/loop": { body: "", status: 302, headers: { location: "/loop" } },
    });

    const res = await get({ image: `${origin.url}/loop` });

    expect(res.statusCode).toBe(502);
    expect(origin.hits["/loop"]).toBe(MAX_REDIRECTS + 1);
  });
});

describe("GET /cache — upstream limits [BUG-24]", () => {
  it("tolerates an origin that is slow but inside the timeout", async () => {
    const jpeg = await makeJpeg({ width: 100, height: 100, quality: 80 });
    origin = await startOrigin({
      "/slow.jpg": { body: jpeg, contentType: "image/jpeg", delayMs: 150 },
    });

    app = buildServer({
      logger: false,
      trustedOrigins: [origin.url],
      upstreamTimeoutMs: 2_000,
    });
    const res = await get({ image: `${origin.url}/slow.jpg` });

    expect(res.statusCode).toBe(200);
  });

  it("refuses an upstream body over the configured ceiling", async () => {
    const jpeg = await makeJpeg({ width: 800, height: 600, quality: 100 });
    origin = await startOrigin({ "/big.jpg": { body: jpeg, contentType: "image/jpeg" } });

    app = buildServer({
      logger: false,
      trustedOrigins: [origin.url],
      maxUpstreamBytes: 1_024,
    });
    const res = await get({ image: `${origin.url}/big.jpg` });

    expect(jpeg.byteLength).toBeGreaterThan(1_024);
    expect(res.statusCode).toBe(502);
  });
});

describe("GET /cache — byte fidelity [BUG-19]", () => {
  it("does not corrupt bytes despite the 'binary' encoding argument", async () => {
    // Buffer.from(buffer, "binary") ignores the encoding when the input is
    // already a Buffer, so this is a needless full copy rather than corruption.
    // The wasted copy is measured in the benchmark, not asserted here.
    const gif = makeLoopingGif({ frames: 3 });
    origin = await startOrigin({ "/anim.gif": { body: gif, contentType: "image/gif" } });

    const res = await get({ image: `${origin.url}/anim.gif` });

    expect(Buffer.compare(res.rawPayload, gif)).toBe(0);
  });
});

/**
 * BUG LEDGER — desired behaviour, currently failing.
 * Flip `it.fails` to `it` as each bug is fixed. See BUGS.md.
 */
describe("bug ledger", () => {
  it("BUG-15: cache hits carry the same Cache-Control as misses", async () => {
    const jpeg = await makeJpeg({ width: 200, height: 200, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    await get({ image: `${origin.url}/cat.jpg`, width: "100" });
    const hit = await get({ image: `${origin.url}/cat.jpg`, width: "100" });

    expect(hit.headers["cache-control"]).toContain("max-age=2592000");
  });

  it("BUG-21: unsupported mimes are cached too", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>';
    origin = await startOrigin({ "/i.svg": { body: svg, contentType: "image/svg+xml" } });

    await get({ image: `${origin.url}/i.svg` });
    await get({ image: `${origin.url}/i.svg` });

    expect(origin.hits["/i.svg"]).toBe(1);
  });

  it("BUG-17: quality should be part of the cache key", async () => {
    countResponseMisses();
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    await get({ image: `${origin.url}/cat.jpg`, width: "200", quality: "30" });
    await get({ image: `${origin.url}/cat.jpg`, width: "200", quality: "90" });

    expect(origin.hits["/cat.jpg"]).toBe(2);
  });

  it("BUG-3: ?quality= should change the output bytes", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const low = await get({ image: `${origin.url}/cat.jpg`, width: "200", quality: "20" });
    clearCache();
    const high = await get({ image: `${origin.url}/cat.jpg`, width: "200", quality: "95" });

    expect(low.rawPayload.byteLength).toBeLessThan(high.rawPayload.byteLength);
  });

  it("BUG-4: ?format=webp should return a webp", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "200", format: "webp" });

    expect(res.headers["content-type"]).toContain("image/webp");
  });

  it("BUG-18: a quality-100 jpeg should still be resized and compressed", async () => {
    const jpeg = await makeJpeg({ width: 800, height: 600, quality: 100 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });

    const res = await get({ image: `${origin.url}/cat.jpg`, width: "100" });
    const sharp = (await import("sharp")).default;

    expect((await sharp(res.rawPayload).metadata()).width).toBe(100);
  });

  it("BUG-22: a non-image upstream content-type is not relayed", async () => {
    const jpeg = await makeJpeg({ width: 100, height: 100, quality: 80 });
    origin = await startOrigin({
      "/cat.jpg": { body: jpeg, contentType: "text/html; charset=utf-8" },
    });

    const res = await get({ image: `${origin.url}/cat.jpg` });

    expect(res.headers["content-type"]).not.toContain("text/html");
  });

  it("BUG-26: an undecodable payload should fall back, not 500", async () => {
    origin = await startOrigin({
      "/broken.png": { body: UNDECODABLE, contentType: "image/png" },
    });

    const res = await get({ image: `${origin.url}/broken.png`, width: "100" });

    expect(res.statusCode).toBe(200);
  });

  it("BUG-25: loopback and link-local targets should be refused", async () => {
    origin = await startOrigin({ "/internal": { body: "secret", contentType: "text/plain" } });

    const res = await getUntrusted({ image: `${origin.url}/internal` });

    expect(res.statusCode).toBe(403);
    expect(origin.totalHits()).toBe(0);
  });

  it("BUG-24: a slow origin should be cut off by a request timeout", async () => {
    const jpeg = await makeJpeg({ width: 100, height: 100, quality: 80 });
    origin = await startOrigin({
      "/slow.jpg": { body: jpeg, contentType: "image/jpeg", delayMs: 1_500 },
    });

    // an explicit short timeout rather than the production default, so the test
    // asserts the mechanism without depending on what that default happens to be
    app = buildServer({
      logger: false,
      trustedOrigins: [origin.url],
      upstreamTimeoutMs: 100,
    });
    const res = await get({ image: `${origin.url}/slow.jpg` });

    expect(res.statusCode).toBe(504);
  });

  it("BUG-23: concurrent cold requests coalesce to one fetch", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, quality: 80 });
    origin = await startOrigin({
      "/cat.jpg": { body: jpeg, contentType: "image/jpeg", delayMs: 50 },
    });

    await Promise.all(
      Array.from({ length: 8 }, () => get({ image: `${origin!.url}/cat.jpg`, width: "200" }))
    );

    expect(origin.hits["/cat.jpg"]).toBe(1);
  });
});
