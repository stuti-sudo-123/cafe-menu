// Turns your original dish photos into small WebP files for the website.
// Cut-outs with a see-through background are also trimmed, so all dishes look the same size.
//
// 1. Make a folder called  dish-photos  in the project root (next to package.json, NOT inside public).
// 2. Put your original photos in it (PNG, JPG or WebP; cut-outs with a see-through background are fine).
// 3. Run:   node optimize-dish-photos.mjs
// 4. The small versions appear in  public/images/dishes/  (your originals are never touched).
//
// Needs the image tool once:   npm i -D sharp

import sharp from "sharp";
import { readdirSync, mkdirSync, statSync } from "fs";
import path from "path";

const inDir = "dish-photos";
const outDir = "public/images/dishes";
const WIDTH = 700;   // shown at about 180-250px, so 700px stays sharp on phones; lower it (e.g. 560) for even smaller files
const QUALITY = 80;  // 75-85 is the sweet spot

mkdirSync(outDir, { recursive: true });

const files = readdirSync(inDir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
if (!files.length) console.log(`No photos found in "${inDir}". Put your originals there first.`);

for (const f of files) {
  const name = path.parse(f).name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const out = `${outDir}/${name}.webp`;
  const meta = await sharp(`${inDir}/${f}`).metadata();
  let img = sharp(`${inDir}/${f}`).rotate(); // respects the phone's orientation
  if (meta.hasAlpha) {
    // cut-out photo: remove the empty see-through border, so every dish fills its frame the same way
    img = img
      .trim({ threshold: 10 })
      .extend({ top: 14, bottom: 14, left: 14, right: 14, background: { r: 0, g: 0, b: 0, alpha: 0 } });
  }
  await img
    .resize({ width: WIDTH, withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toFile(out);
  console.log(`done  ${f}  ->  /images/dishes/${name}.webp  (${Math.round(statSync(out).size / 1024)} KB)`);
}