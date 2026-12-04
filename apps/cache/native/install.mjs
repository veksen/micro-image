// Copies the library `cargo build --release` produced to native/compress.node, the name
// Node loads an addon by. Run through `npm run build:native`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = {
  darwin: "libmicro_image_compress.dylib",
  linux: "libmicro_image_compress.so",
  win32: "micro_image_compress.dll",
}[process.platform];

if (!file) {
  throw new Error(`no native build for platform ${process.platform}`);
}

fs.copyFileSync(path.join(here, "target/release", file), path.join(here, "compress.node"));
console.log(`native/compress.node <- target/release/${file}`);
