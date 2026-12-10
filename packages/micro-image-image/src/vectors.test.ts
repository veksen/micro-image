import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { generateUrl } from "./providers/micro-image";
import { ladderWidths } from "./image.component";
import type { MicroImageOptions } from "./providers/micro-image";

/**
 * `vectors.json` is the contract between this package and the Flutter package
 * (`packages/micro-image-flutter`), which asserts against the same file. Dart
 * cannot import this code, so the file is what keeps the two URL builders and
 * width ladders from drifting apart. A change here that breaks a vector is a
 * change to both packages.
 */
const vectors: {
  url: { options: MicroImageOptions; expected: string }[];
  ladder: { intrinsicWidth: number | null; widths: number[] }[];
} = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url), "utf8"));

describe("shared vectors", () => {
  it.each(vectors.url)("builds $expected", ({ options, expected }) => {
    expect(generateUrl(options)).toBe(expected);
  });

  it.each(vectors.ladder)(
    "ladders intrinsic width $intrinsicWidth",
    ({ intrinsicWidth, widths }) => {
      expect(ladderWidths(intrinsicWidth ?? undefined)).toEqual(widths);
    }
  );
});
