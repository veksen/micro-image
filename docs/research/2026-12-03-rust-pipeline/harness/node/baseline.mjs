import { sharp } from "./common.mjs";
await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } })
  .raw()
  .toBuffer();
