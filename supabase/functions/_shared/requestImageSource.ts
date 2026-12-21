import { Buffer } from 'node:buffer';
import Jimp from 'npm:jimp-compact@0.16.1';
import { imageBase64, pngBytes } from '../../../packages/core/src/automaticImage.ts';

/** Bound dimensions before decoding untrusted PNG/JPEG. Never read paths or external URLs. */
export function sourceDimensions(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && bytes.slice(0, 8).join() === '137,80,78,71,13,10,26,10')
    return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes[0] === 255 && bytes[1] === 216) {
    let i = 2;
    while (i + 4 < bytes.length) {
      if (bytes[i++] !== 255) throw new Error('Invalid reference image');
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (marker === 217 || marker === 218) break;
      const length = view.getUint16(i);
      if (length < 2 || i + length > bytes.length) break;
      if ([192, 193, 194].includes(marker) && length >= 8)
        return { height: view.getUint16(i + 3), width: view.getUint16(i + 5) };
      i += length;
    }
  }
  throw new Error(
    'This reference format cannot make a picture. Use the saved request without a preview.',
  );
}
/** Canonical server rendition of the exact owned attachment, never a replacement client photo. */
export async function normalizeRequestImage(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) throw new Error('Reference is too large');
  const size = sourceDimensions(bytes);
  if (!size.width || !size.height || size.width * size.height > 16_000_000)
    throw new Error('Reference dimensions unsupported');
  let image;
  try {
    image = await Jimp.read(Buffer.from(bytes));
  } catch {
    throw new Error('The saved reference photo could not be decoded. Your request is unchanged.');
  }
  const scale = Math.min(1, 1024 / Math.max(image.bitmap.width, image.bitmap.height));
  if (scale < 1)
    image.resize(
      Math.max(1, Math.round(image.bitmap.width * scale)),
      Math.max(1, Math.round(image.bitmap.height * scale)),
    );
  const png = new Uint8Array(await image.getBufferAsync('image/png'));
  return pngBytes(imageBase64(png));
}
