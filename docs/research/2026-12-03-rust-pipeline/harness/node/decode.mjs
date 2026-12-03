// node decode.mjs <in> <out.png> — decode any format with libvips for scoring.
import { sharp } from "./common.mjs";
await sharp(process.argv[2]).png({ compressionLevel: 1 }).toFile(process.argv[3]);
