/** Authored visual alternatives for the fixed stock feminine mesh only.
 * Not measurements, anatomical validation, or a clothing-fit prediction.
 * Always start with stock positions; never apply to a measured snapshot.
 */
export const illustrativeShapeKeys = Object.freeze([
  'standard',
  'fuller-bust',
  'fuller-hips',
  'fuller-hips-and-seat',
  'curvier',
]);
const bump = (v, center, radius) => {
  const t = Math.abs((v - center) / radius);
  return t >= 1 ? 0 : (1 - t * t) ** 3;
};
const smooth = (v, lo, hi) => {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
export function illustrativeShapePositions(stockPositions, shape = 'standard') {
  if (!illustrativeShapeKeys.includes(shape)) throw new Error('Unknown illustrative shape');
  if (stockPositions.length % 3 || !Array.from(stockPositions).every(Number.isFinite))
    throw new Error('Invalid stock positions');
  const result = new Float32Array(stockPositions);
  for (let i = 0; i < result.length; i += 3) {
    const x = stockPositions[i],
      y = stockPositions[i + 1],
      z = stockPositions[i + 2];
    if (shape === 'fuller-bust' || shape === 'curvier') {
      // Front (+Z) only; paired compact lobes leave shoulders/back/waist unchanged.
      const w = bump(Math.abs(x), 0.085, 0.105) * bump(y, 1.385, 0.15) * smooth(z, 0.055, 0.13);
      result[i + 2] += 0.035 * w;
    }
    if (shape === 'fuller-hips' || shape === 'fuller-hips-and-seat' || shape === 'curvier') {
      // Smooth pelvic/upper-thigh silhouette, no changes above the waist.
      const w = bump(y, 0.99, 0.23) * bump(z, 0.065, 0.24);
      result[i] +=
        Math.sign(x) *
        (shape === 'fuller-hips' ? 0.019 : 0.024) *
        w *
        smooth(Math.abs(x), 0.08, 0.19) *
        (1 - smooth(Math.abs(x), 0.24, 0.34));
    }
    if (shape === 'fuller-hips-and-seat' || shape === 'curvier') {
      // Posterior-only paired seat lobes. Smoothly fade before lower back,
      // groin/front pelvis and lower thighs; do not scale the whole pelvis.
      const seat =
        bump(Math.abs(x), 0.105, 0.14) * bump(y, 1.06, 0.2) * (1 - smooth(z, -0.08, 0.035));
      result[i + 2] -= 0.04 * seat;
    }
  }
  return result;
}
