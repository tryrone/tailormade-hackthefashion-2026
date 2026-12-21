import type { OutfitPreview } from './outfitPreview.ts';
import type { MeasurementKey } from './measurements.ts';
import type { GarmentDesign } from './garmentDesign.ts';
export type ReferencePreviewStatus =
  'queued' | 'processing' | 'review' | 'ready' | 'unavailable' | 'cancelled';
export type ReferencePreviewJob = {
  id: string;
  order_id: string;
  reference_id: string;
  attempt: number;
  status: ReferencePreviewStatus;
  interpretation: string;
  inferred_details: string;
  processor: string;
  consent_version: string;
  snapshot: OutfitPreview;
  revision: number;
  asset_path: string | null;
  asset_hash: string | null;
  asset_manifest: GarmentAssetManifest | null;
  reason: string | null;
  created_at: string;
  design?: GarmentDesign | null;
  pipeline?: 'manual' | 'local_blender';
  automatic_release?: boolean;
  release_policy?: string | null;
  analysis_id?: string | null;
  /** Administrator-only diagnostic evidence; omitted from customer/tailor pages. */
  generation_report?: Record<string, unknown> | null;
};
export type ReferencePreviewSettings = {
  enabled: boolean;
  processor: string;
  disclosure: string;
  consent_version: string;
  route?: 'manual' | 'local_blender';
  automatic_mode?: boolean;
  automatic_release_enabled?: boolean;
  analysis_enabled?: boolean;
};
export type ReferencePreviewPage = {
  settings: ReferencePreviewSettings;
  jobs: ReferencePreviewJob[];
};
export const referencePreviewStatus: Record<ReferencePreviewStatus, string> = {
  queued: 'Queued for preparation',
  processing: 'Preparing your preview',
  review: 'Checking your preview',
  ready: 'Preview ready',
  unavailable: 'Preview unavailable',
  cancelled: 'Preview cancelled',
};
export const previewReviewChecks = [
  'reference_identity',
  'openings_and_joins',
  'no_clipping',
  'body_and_size_matrix',
  'all_fits',
  'ios_android_web',
  'rights_and_privacy',
] as const;
export type MorphGarmentManifest = {
  version: 1;
  model: 'hm08-shaped-v1';
  form: OutfitPreview['form'];
  garment: OutfitPreview['garment'];
  base_height: number;
  measurements: Partial<Record<MeasurementKey, { min: number; base: number; max: number }>>;
};
export type SimulatedGarmentManifest = {
  version: 2;
  mode: 'simulated_snapshot';
  model: 'hm08-shaped-v1';
  form: OutfitPreview['form'];
  garment: OutfitPreview['garment'];
  base_height: number;
  snapshot: OutfitPreview;
  provenance: {
    pipeline: 'tm-pattern-blender-v1' | 'tm-pattern-blender-v2';
    reference_sha256: string;
    design: GarmentDesign;
  };
};
export type GarmentAssetManifest = MorphGarmentManifest | SimulatedGarmentManifest;
/** No extrapolation: an asset is shown only inside its reviewed deformation envelope. */
export function garmentProblem(
  manifest: GarmentAssetManifest,
  snapshot: OutfitPreview,
): string | null {
  if (
    ![1, 2].includes(manifest.version) ||
    manifest.model !== snapshot.model ||
    manifest.form !== snapshot.form ||
    manifest.garment !== snapshot.garment
  )
    return 'This garment has not been prepared for this body and outfit.';
  if (manifest.version === 2) {
    const frozen = manifest.snapshot;
    if (
      manifest.mode !== 'simulated_snapshot' ||
      !frozen ||
      frozen.version !== 1 ||
      frozen.colour !== snapshot.colour ||
      frozen.model !== snapshot.model ||
      frozen.form !== snapshot.form ||
      frozen.garment !== snapshot.garment ||
      frozen.fit !== snapshot.fit ||
      Object.keys(frozen.measurements).sort().join() !==
        Object.keys(snapshot.measurements).sort().join() ||
      Object.entries(snapshot.measurements).some(
        ([key, v]) => frozen.measurements[key as MeasurementKey] !== v,
      )
    )
      return 'This garment was simulated for the saved order measurements and fit. Changed measurements require a new preview.';
    return null;
  }
  for (const [key, value] of Object.entries(snapshot.measurements)) {
    const range = manifest.measurements[key as MeasurementKey];
    if (
      !range ||
      ![range.min, range.base, range.max].every(Number.isFinite) ||
      range.min >= range.base ||
      range.base >= range.max ||
      !Number.isFinite(value) ||
      value! < range.min ||
      value! > range.max
    )
      return 'This garment is outside its reviewed measurement range. Your order can continue without a preview.';
  }
  return null;
}
export function garmentWeights(
  manifest: GarmentAssetManifest,
  snapshot: OutfitPreview,
): Record<string, number> {
  const problem = garmentProblem(manifest, snapshot);
  if (problem) throw new Error(problem);
  if (manifest.version === 2) return {};
  const weights: Record<string, number> = {};
  for (const [key, value] of Object.entries(snapshot.measurements)) {
    const range = manifest.measurements[key as MeasurementKey]!;
    weights[`${key}_low`] =
      value! < range.base ? (range.base - value!) / (range.base - range.min) : 0;
    weights[`${key}_high`] =
      value! > range.base ? (value! - range.base) / (range.max - range.base) : 0;
  }
  for (const fit of ['fitted', 'regular', 'relaxed', 'oversized'])
    weights[`fit_${fit}`] = fit === snapshot.fit ? 1 : 0;
  return weights;
}
