import crypto from 'crypto';
import sharp from 'sharp';
import { HttpError } from './http';
import { isSampleKey } from './samples';
import { storage } from './storage';

/**
 * Validates an uploaded image by decoding it (not by trusting the MIME header),
 * re-encodes to WebP (which strips EXIF, including any GPS tags) and stores a
 * full-size and a small thumbnail version.
 */
export async function processAndStoreImage(buf: Buffer): Promise<{ imageKey: string; thumbKey: string }> {
  let meta: sharp.Metadata;
  try {
    meta = await sharp(buf, { limitInputPixels: 40_000_000 }).metadata();
  } catch { throw new HttpError(400, 'File is not a valid image', 'image_invalid'); }
  if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) {
    throw new HttpError(400, 'Only JPEG, PNG or WebP images are allowed', 'image_invalid');
  }
  const id = crypto.randomBytes(16).toString('hex');
  const full = await sharp(buf).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const thumb = await sharp(buf).rotate().resize({ width: 240, height: 240, fit: 'cover' }).webp({ quality: 70 }).toBuffer();
  const imageKey = `listings/${id}.webp`;
  const thumbKey = `listings/${id}_t.webp`;
  const [fullRef, thumbRef] = await Promise.all([
    storage.put(imageKey, full, 'image/webp'),
    storage.put(thumbKey, thumb, 'image/webp'),
  ]);
  return { imageKey: fullRef, thumbKey: thumbRef };
}

export async function deleteImages(keys: Array<string | null | undefined>) {
  for (const k of keys) if (k && !isSampleKey(k)) await storage.remove(k).catch((e) => console.error('image cleanup failed', e));
}
