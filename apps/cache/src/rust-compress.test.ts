import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildServer, compress, maxHeight } from "./server";
import { clearCache } from "./cache";
import { loadRustAddon, nativeAddonPath, parseCompressEngine } from "./rust-compress";
import { makeJpeg, makePng, makeWebp, startOrigin, type Origin } from "./test-helpers";

describe("parseCompressEngine", () => {
  it("defaults to sharp", () => {
    expect(parseCompressEngine(undefined)).toBe("sharp");
    expect(parseCompressEngine("")).toBe("sharp");
  });

  it("accepts rust", () => {
    expect(parseCompressEngine("rust")).toBe("rust");
  });

  it("refuses anything else rather than guessing", () => {
    expect(() => parseCompressEngine("rsut")).toThrow(/COMPRESS_ENGINE/);
  });
});

const built = loadRustAddon() !== null;
if (!built) {
  console.warn(
    `skipping the Rust engine tests: ${nativeAddonPath} is not built (npm run build:native)`
  );
}

/** A source with alpha, so the encoders have a fourth channel to keep or drop. */
function makeAlphaPng(width = 400, height = 300): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r: 200, g: 80, b: 40, alpha: 0.5 } },
  })
    .png()
    .toBuffer();
}

describe.skipIf(!built)("compress with the Rust engine", () => {
  it.each([
    ["image/avif", "heif"],
    ["image/jpeg", "jpeg"],
    ["image/png", "png"],
  ])("encodes %s at the requested width", async (contentType, format) => {
    const jpeg = await makeJpeg({ width: 800, height: 600, content: "noise", quality: 90 });

    const out = await compress(jpeg, { contentType, width: 320 }, "rust");
    const meta = await sharp(out).metadata();

    expect(meta.format).toBe(format);
    expect([meta.width, meta.height]).toEqual([320, 240]);
  });

  it.each([
    ["png", makePng],
    ["webp", makeWebp],
  ])("decodes %s input", async (_, make) => {
    const source = await make({ width: 640, height: 480, content: "gradient" });

    const out = await compress(source, { contentType: "image/jpeg", width: 200 }, "rust");

    expect((await sharp(out).metadata()).width).toBe(200);
  });

  it("does not enlarge beyond the source width", async () => {
    const jpeg = await makeJpeg({ width: 100, height: 80 });

    const out = await compress(jpeg, { contentType: "image/jpeg", width: 900 }, "rust");

    expect((await sharp(out).metadata()).width).toBe(100);
  });

  it("fits a tall image inside the height cap", async () => {
    const tall = await makePng({ width: 100, height: maxHeight * 2, content: "flat" });

    const out = await compress(tall, { contentType: "image/png" }, "rust");
    const meta = await sharp(out).metadata();

    expect([meta.width, meta.height]).toEqual([50, maxHeight]);
  });

  it("keeps alpha in AVIF and PNG", async () => {
    const png = await makeAlphaPng();

    for (const contentType of ["image/avif", "image/png"]) {
      const out = await compress(png, { contentType, width: 200 }, "rust");
      expect((await sharp(out).metadata()).hasAlpha).toBe(true);
    }
  });

  it("blurs without changing the dimensions", async () => {
    const jpeg = await makeJpeg({ width: 400, height: 300, content: "noise", quality: 90 });

    const plainOut = await compress(jpeg, { contentType: "image/png", width: 200 }, "rust");
    const blurred = await compress(
      jpeg,
      { contentType: "image/png", width: 200, blur: 20 },
      "rust"
    );
    const [plain, soft] = await Promise.all([plainOut, blurred].map((b) => sharp(b).stats()));

    expect((await sharp(blurred).metadata()).width).toBe(200);
    // noise blurred at sigma 20 flattens towards its mean
    expect(soft!.channels[0]!.stdev).toBeLessThan(plain!.channels[0]!.stdev / 4);
  });

  it("converts an embedded Display P3 profile to sRGB as sharp does", async () => {
    const p3 = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 230, g: 40, b: 40 } },
    })
      .withIccProfile("p3")
      .png()
      .toBuffer();

    const fromRust = await sharp(await compress(p3, { contentType: "image/png" }, "rust"))
      .raw()
      .toBuffer();
    const fromSharp = await sharp(await compress(p3, { contentType: "image/png" }))
      .raw()
      .toBuffer();

    // moxcms and lcms agree to 1 in 255 on this profile
    const diff = Math.max(...fromRust.map((v, i) => Math.abs(v - fromSharp[i]!)));
    expect(diff).toBeLessThanOrEqual(1);
  });

  it.each(["image/webp", "image/gif"])("hands %s output to sharp", async (contentType) => {
    const jpeg = await makeJpeg({ width: 400, height: 300 });

    const out = await compress(jpeg, { contentType, width: 200 }, "rust");

    expect((await sharp(out).metadata()).format).toBe(contentType.slice("image/".length));
  });

  it("hands bytes it cannot decode to sharp, which rejects them", async () => {
    await expect(
      compress(Buffer.from("not an image"), { contentType: "image/jpeg" }, "rust")
    ).rejects.toThrow(/unsupported image format/);
  });

  it("hands a CMYK jpeg, which it does not decode, to sharp", async () => {
    const cmyk = await sharp(await makeJpeg({ width: 400, height: 300 }))
      .toColourspace("cmyk")
      .jpeg()
      .toBuffer();
    expect((await sharp(cmyk).metadata()).space).toBe("cmyk");

    const out = await compress(cmyk, { contentType: "image/png", width: 200 }, "rust");

    expect((await sharp(out).metadata()).width).toBe(200);
  });

  it("flattens alpha onto black for jpeg, as sharp does", async () => {
    const clear = await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 0 },
      },
    })
      .png()
      .toBuffer();

    const out = await compress(clear, { contentType: "image/jpeg" }, "rust");
    const { channels } = await sharp(out).stats();

    expect(channels.map((c) => Math.round(c.mean))).toEqual([0, 0, 0]);
  });

  it("decodes a static gif", async () => {
    const gif = await sharp(await makePng({ width: 300, height: 200 }))
      .gif()
      .toBuffer();

    const out = await compress(gif, { contentType: "image/png", width: 150 }, "rust");
    const meta = await sharp(out).metadata();

    expect([meta.width, meta.height]).toEqual([150, 100]);
  });
});

describe.skipIf(!built)("GET /cache with the Rust engine", () => {
  let app: FastifyInstance | undefined;
  let origin: Origin | undefined;

  afterEach(async () => {
    await app?.close();
    await origin?.close();
    clearCache();
  });

  /** GIF89a, 2x2 canvas, one 1x1 frame at (10, 1): it starts outside the logical screen. */
  const gifFrameOffCanvas = Buffer.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 2, 0, 2, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 255, 0x2c, 10, 0,
    1, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0, 0x3b,
  ]);

  it("survives a gif frame placed outside its canvas", async () => {
    origin = await startOrigin({
      "/odd.gif": { body: gifFrameOffCanvas, contentType: "image/gif" },
    });
    app = buildServer({ logger: false, trustedOrigins: [origin.url], compressEngine: "rust" });

    const res = await app.inject({
      method: "GET",
      url: "/cache",
      query: { image: `${origin.url}/odd.gif`, format: "png" },
    });

    expect(res.statusCode).toBe(200);
  });

  it("serves a resized AVIF", async () => {
    const jpeg = await makeJpeg({ width: 800, height: 600, content: "noise", quality: 90 });
    origin = await startOrigin({ "/cat.jpg": { body: jpeg, contentType: "image/jpeg" } });
    app = buildServer({ logger: false, trustedOrigins: [origin.url], compressEngine: "rust" });

    const res = await app.inject({
      method: "GET",
      url: "/cache",
      query: { image: `${origin.url}/cat.jpg`, width: "200", format: "avif" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("image/avif");
    expect((await sharp(res.rawPayload).metadata()).width).toBe(200);
  });
});
