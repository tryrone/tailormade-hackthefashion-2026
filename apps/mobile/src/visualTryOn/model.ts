import type { OutfitPreview } from '@tailormade/core';

// Fixed synthetic engineering body: template adaptation to other bodies is a later milestone.
export const visualTrialBody: OutfitPreview = {
  fit: 'regular',
  form: 'feminine',
  model: 'hm08-shaped-v1',
  colour: 'navy',
  garment: 'dress',
  version: 1,
  measurements: {
    hip: 118,
    back: 49,
    neck: 44,
    chest: 116,
    waist: 110,
    height: 188,
    abdomen: 114,
    shoulder: 50,
    upperArm: 39,
  },
};
export type PhotoPlacement = { x: number; y: number; scale: number; rotation: number };
export const defaultPlacement: PhotoPlacement = { x: 0, y: 0, scale: 1, rotation: 0 };
export function validPlacement(p: PhotoPlacement) {
  return (
    p &&
    [p.x, p.y, p.scale, p.rotation].every(Number.isFinite) &&
    Math.abs(p.x) <= 1 &&
    Math.abs(p.y) <= 1 &&
    p.scale >= 0.25 &&
    p.scale <= 3 &&
    Math.abs(p.rotation) <= Math.PI
  );
}
export function validPhotoData(data: unknown): data is string {
  return (
    typeof data === 'string' &&
    data.length <= 6_000_000 &&
    /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)
  );
}
