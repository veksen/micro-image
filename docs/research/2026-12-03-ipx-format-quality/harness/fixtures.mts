// Writes the sources into scratch/img. Run from apps/cache so sharp and the
// benchmark fixture resolve: ../../node_modules/.bin/tsx <this file>
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { photoJpeg } from "../../../../apps/cache/benchmark/fixtures";

const dir = new URL("../scratch/img/", import.meta.url).pathname;
const repo = (path: string) => new URL(`../../../../${path}`, import.meta.url);
mkdirSync(dir, { recursive: true });

writeFileSync(`${dir}photo.jpg`, await photoJpeg());
copyFileSync(repo("apps/docs/public/neom-bA32w6lebJg-unsplash.jpg"), `${dir}neom.jpg`);
copyFileSync(repo("apps/docs/public/sniffa.gif"), `${dir}anim.gif`);

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 1600 1200"><rect width="1600" height="1200" fill="#2a6"/><circle cx="800" cy="600" r="400" fill="#fc3"/></svg>\n';
writeFileSync(`${dir}logo.svg`, svg);

// the same svg and gif without an extension, as a CDN or an API might serve them
writeFileSync(`${dir}logo-noext`, svg);
copyFileSync(`${dir}anim.gif`, `${dir}anim-noext`);

// an animated webp source, to check whether ipx kept its animation before this change
await sharp(`${dir}anim.gif`, { animated: true }).webp().toFile(`${dir}anim.webp`);
