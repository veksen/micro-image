// Prints `label<TAB>url` for every URL the probe requests. `new` rows are built
// by the real generateUrl. `main` rows rebuild today's URL: no format, quality
// 75. `alt` rows are alternatives that were measured and rejected.
import { generateUrl } from "../../../../packages/micro-image-image/src/providers/ipx.ts";

const url = process.argv[2];
const rows: Array<[string, string]> = [];

for (const [src, width] of [
  ["photo.jpg", 400],
  ["photo.jpg", 1900],
  ["neom.jpg", 400],
  ["neom.jpg", 1900],
  ["anim.gif", 400],
  ["anim.webp", 400],
  ["logo.svg", 400],
  ["logo-noext", 400],
] as const) {
  rows.push([`main ${src} ${width}`, `${url}/width_${width},quality_75/${src}`]);
  rows.push([`new ${src} ${width}`, generateUrl({ url, src, width })]);
}

rows.push([
  "new placeholder neom.jpg 500",
  generateUrl({ url, src: "neom.jpg", width: 500, blur: 5 }),
]);
rows.push([
  "new neom.jpg 400 format jpg",
  generateUrl({ url, src: "neom.jpg", width: 400, format: "jpg" }),
]);
rows.push([
  "new logo.svg 400 format png",
  generateUrl({ url, src: "logo.svg", width: 400, format: "png" }),
]);
for (const src of ["logo-noext", "anim-noext"]) {
  rows.push([
    `new ${src} 400 format original`,
    generateUrl({ url, src, width: 400, format: "original" }),
  ]);
}
rows.push(["alt anim.gif 400 format_auto", `${url}/width_400,format_auto/anim.gif`]);
rows.push([
  "alt anim.gif 400 format_auto,animated",
  `${url}/width_400,format_auto,animated/anim.gif`,
]);
rows.push(["alt logo-noext 400 format_svg", `${url}/width_400,format_svg/logo-noext`]);
rows.push(["alt logo-noext 400 format_original", `${url}/width_400,format_original/logo-noext`]);

for (const [label, u] of rows) console.log(`${label}\t${u}`);
