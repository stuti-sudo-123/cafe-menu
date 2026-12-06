import sharp from "sharp";
import { readdirSync } from "fs";

const dir = "public/images";
for (const f of readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".png"))) {
  await sharp(`${dir}/${f}`)
    .resize({ width: 600, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(`${dir}/${f.replace(/\.png$/i, ".webp")}`);
  console.log("done", f);
}