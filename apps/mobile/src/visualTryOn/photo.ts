export type Crop = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
export type PhotoEdits = { crop: Crop; polygon: Point[] };
export const emptyPhotoEdits: PhotoEdits = {
  crop: { x: 0, y: 0, width: 1, height: 1 },
  polygon: [],
};
export const limits = {
  bytes: 12 * 1024 * 1024,
  pixels: 16_000_000,
  edge: 1024,
  outputBytes: 4_400_000,
};
export function validEdits(value: unknown): value is PhotoEdits {
  const e = value as PhotoEdits;
  const c = e?.crop;
  return Boolean(
    c &&
    [c.x, c.y, c.width, c.height].every(Number.isFinite) &&
    c.x >= 0 &&
    c.y >= 0 &&
    c.width >= 0.05 &&
    c.height >= 0.05 &&
    c.x + c.width <= 1.000001 &&
    c.y + c.height <= 1.000001 &&
    Array.isArray(e.polygon) &&
    e.polygon.length <= 64 &&
    e.polygon.every(
      (p) =>
        p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        p.x >= 0 &&
        p.y >= 0 &&
        p.x <= 1 &&
        p.y <= 1,
    ),
  );
}
export function checkInput(bytes: number, width: number, height: number) {
  if (
    !Number.isFinite(bytes) ||
    bytes <= 0 ||
    bytes > limits.bytes ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > limits.pixels
  )
    throw new Error('Choose a photo up to 12 MB and 16 megapixels.');
}
export function resizedDimensions(width: number, height: number, edge = limits.edge) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
export type PhotoMetadata = {
  version: 1;
  sourceHash: string;
  normalizedHash: string;
  sourceBytes: number;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  frame: 'decoded-oriented-v1';
  mime: 'image/png';
};
export type PreparedPhoto = {
  source: Uint8Array;
  normalized: Uint8Array;
  data: string;
  metadata: PhotoMetadata;
};
export function validMetadata(m: unknown): m is PhotoMetadata {
  const p = m as PhotoMetadata;
  return Boolean(
    p &&
    p.version === 1 &&
    p.frame === 'decoded-oriented-v1' &&
    p.mime === 'image/png' &&
    /^[a-f0-9]{64}$/.test(p.sourceHash) &&
    /^[a-f0-9]{64}$/.test(p.normalizedHash) &&
    Number.isInteger(p.sourceBytes) &&
    p.sourceBytes > 0 &&
    p.sourceBytes <= limits.bytes &&
    [p.width, p.height, p.originalWidth, p.originalHeight].every(
      (n) => Number.isInteger(n) && n > 0,
    ) &&
    Math.max(p.width, p.height) <= limits.edge &&
    p.originalWidth * p.originalHeight <= limits.pixels,
  );
}
export function bytesData(bytes: Uint8Array) {
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += 8192)
    text += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return 'data:image/png;base64,' + btoa(text);
}
