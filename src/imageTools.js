// Shared by the admin editors: shrinks and tidies a photo in the browser before it is uploaded.
// Lives in src/ next to supabase.js.

export const MAX_ORIGINAL = 15 * 1024 * 1024; // the photo you choose can be up to 15 MB (straight from a phone is fine)
export const MAX_UPLOADED = 2 * 1024 * 1024; // after shrinking, what is stored must be under 2 MB (it will be far smaller)

// Shrinks a photo in the browser before it is uploaded: resized to maxWidth and converted to WebP.
// Keeps see-through backgrounds. If the browser can't do it, the original is uploaded unchanged.
export async function shrinkImage(file, maxWidth = 700, quality = 0.82) {
  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); // respects the phone's rotation
  } catch {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      return file;
    }
  }
  const scale = Math.min(1, maxWidth / bitmap.width);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  if (bitmap.close) bitmap.close();

  // Cut off the empty see-through border around a cut-out dish, so every dish photo fills its frame
  // the same way (otherwise a photo with a wide empty margin looks smaller than one without).
  let out = canvas;
  try {
    const { data } = ctx.getImageData(0, 0, w, h);
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 30) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX >= 0) {
      const pad = Math.round(Math.max(w, h) * 0.03); // a little breathing room so shadows aren't clipped
      const x0 = Math.max(0, minX - pad);
      const y0 = Math.max(0, minY - pad);
      const cw = Math.min(w - 1, maxX + pad) - x0 + 1;
      const ch = Math.min(h - 1, maxY + pad) - y0 + 1;
      if (cw < w * 0.97 || ch < h * 0.97) { // only when there is real empty space (ordinary photos are left alone)
        const trimmed = document.createElement("canvas");
        trimmed.width = cw;
        trimmed.height = ch;
        trimmed.getContext("2d").drawImage(canvas, x0, y0, cw, ch, 0, 0, cw, ch);
        out = trimmed;
      }
    }
  } catch {
    /* the browser wouldn't let us read the pixels: skip trimming */
  }
  const blob = await new Promise((resolve) => out.toBlob(resolve, "image/webp", quality));
  if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file; // not smaller, or WebP not supported
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
}