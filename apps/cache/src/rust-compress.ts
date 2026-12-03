import { createRequire } from "node:module";
import path from "node:path";

/**
 * Prototype: `compress()` rebuilt on Rust crates (`native/`), selected with
 * `COMPRESS_ENGINE=rust`. sharp stays the default. Crate choices and their measured
 * gaps: docs/research/2026-12-03-rust-pipeline.
 */
export type CompressEngine = "sharp" | "rust";

/** Unset means sharp. Anything unrecognised fails the boot rather than guessing. */
export function parseCompressEngine(value: string | undefined): CompressEngine {
  if (value === undefined || value === "" || value === "sharp") {
    return "sharp";
  }
  if (value === "rust") {
    return "rust";
  }
  throw new Error(`COMPRESS_ENGINE must be "sharp" or "rust", got "${value}"`);
}

interface NativeOptions {
  contentType?: string;
  width?: number;
  blur?: number;
  quality?: number;
  noOpProfile?: boolean;
}

interface NativeAddon {
  compress(input: Buffer, options: NativeOptions): Promise<Buffer>;
}

/** Built by `npm run build:native`. Resolves the same from src/ and dist/. */
export const nativeAddonPath = path.resolve(__dirname, "../native/compress.node");

let addon: NativeAddon | null | undefined;

/**
 * The addon, or null when it has not been built. Loaded once. A file that exists but
 * fails to load (built for another platform, say) throws its real error.
 */
export function loadRustAddon(): NativeAddon | null {
  if (addon === undefined) {
    try {
      addon = createRequire(__filename)(nativeAddonPath) as NativeAddon;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "MODULE_NOT_FOUND") {
        throw error;
      }
      addon = null;
    }
  }
  return addon;
}

export function compressWithRust(buffer: Buffer, options: NativeOptions): Promise<Buffer> {
  const native = loadRustAddon();
  if (!native) {
    throw new Error(`the rust compress engine needs ${nativeAddonPath}: run npm run build:native`);
  }
  return native.compress(buffer, options);
}
