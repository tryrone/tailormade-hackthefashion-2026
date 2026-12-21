/** Visual-only authored alternatives for the fixed stock masculine mesh.
 * No measurements, physical simulation, anatomical validation, or fit guarantee.
 * Use only on original stock positions, never measured snapshots or prior output.
 */
export const illustrativeMasculineShapeKeys = Object.freeze([
  'standard',
  'broader-shoulders',
  'fuller-torso',
]);
const bump = (v, center, radius) => {
  const t = Math.abs((v - center) / radius);
  return t >= 1 ? 0 : (1 - t * t) ** 3;
};
const smooth = (v, lo, hi) => {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
export function illustrativeMasculineShapePositions(stockPositions, shape = 'standard') {
  if (!illustrativeMasculineShapeKeys.includes(shape))
    throw new Error('Unknown illustrative masculine shape');
  if (
    !stockPositions.length ||
    stockPositions.length % 3 ||
    !Array.from(stockPositions).every(Number.isFinite)
  )
    throw new Error('Invalid stock positions');
  const result = new Float32Array(stockPositions);
  for (let i = 0; i < result.length; i += 3) {
    const x = stockPositions[i],
      y = stockPositions[i + 1],
      z = stockPositions[i + 2];
    if (shape === 'broader-shoulders') {
      // Modest lateral shoulder contour, smoothly blended through upper arms.
      // Neck/head, hands, lower arms and waist are outside the support.
      const w = bump(Math.abs(x), 0.28, 0.23) * bump(y, 1.69, 0.25);
      result[i] += Math.sign(x) * 0.02 * w;
    } else if (shape === 'fuller-torso') {
      // Rounded mid-torso volume, with compact lateral support excluding arms.
      const w = bump(y, 1.31, 0.32) * (1 - smooth(Math.abs(x), 0.2, 0.3));
      result[i] += x * 0.07 * w;
      result[i + 2] += (z - 0.025) * 0.19 * w;
    }
  }
  return result;
}
