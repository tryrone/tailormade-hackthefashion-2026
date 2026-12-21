import {
  previewProblem,
  validateMeasurements,
  measurements,
  type MeasurementValues,
  type OutfitPreview,
  type Profile,
  type MeasurementVersion,
  type Order,
  type Garment,
} from '@tailormade/core';
import revision from './bodyRevision.generated.json';
import { visualTrialBody } from './model';
export type VisualAvatar = {
  version: 1;
  source: 'engineering' | 'saved-measurement' | 'order-snapshot';
  sourceId: string;
  revision: typeof revision;
  snapshot: OutfitPreview;
};
// An initial visual envelope, not a measured garment-fit envelope.
export const visualBodyRange = {
  height: [160, 200],
  neck: [32, 48],
  chest: [88, 132],
  waist: [68, 122],
  abdomen: [74, 128],
  hip: [90, 136],
  shoulder: [36, 55],
  back: [36, 54],
  upperArm: [25, 44],
} as const;
export function snapshotProblem(snapshot: OutfitPreview): string | null {
  if (
    !snapshot?.measurements ||
    typeof snapshot.measurements !== 'object' ||
    Array.isArray(snapshot.measurements) ||
    Object.entries(snapshot.measurements).some(
      ([key, value]) =>
        !Object.hasOwn(measurements, key) || typeof value !== 'number' || !Number.isFinite(value),
    )
  )
    return 'Save valid current measurements before using this styling template.';
  if (
    !snapshot ||
    snapshot.version !== 1 ||
    snapshot.model !== 'hm08-shaped-v1' ||
    snapshot.form !== 'feminine' ||
    snapshot.garment !== 'dress'
  )
    return 'This dress template currently supports the feminine body model only. Your reference and order can continue without a styling preview.';
  if (snapshot.fit !== 'regular' || snapshot.colour !== 'navy')
    return 'This local template has unsupported body configuration.';
  const problem =
    previewProblem(snapshot.measurements, 'dress') ||
    validateMeasurements(snapshot.measurements)[0];
  if (problem) return problem;
  for (const [key, range] of Object.entries(visualBodyRange)) {
    const value = snapshot.measurements[key as keyof MeasurementValues];
    if (!Number.isFinite(value) || value! < range[0] || value! > range[1])
      return 'Your proportions are outside this dress template’s current visual range. Your reference and order can continue unchanged.';
  }
  if (Object.keys(snapshot.measurements).some((key) => !(key in measurements)))
    return 'Body measurements contain an unsupported field.';
  return null;
}
function snapshot(values: MeasurementValues): OutfitPreview {
  // Preserve every saved, recognized measurement, including limbs. Never alter the body to fit the dress.
  return {
    version: 1,
    model: 'hm08-shaped-v1',
    form: 'feminine',
    garment: 'dress',
    fit: 'regular',
    colour: 'navy',
    measurements: Object.fromEntries(
      Object.entries(values).filter(([key, value]) => key in measurements && value !== undefined),
    ),
  };
}
export const engineeringAvatar: VisualAvatar = {
  version: 1,
  source: 'engineering',
  sourceId: 'fixed-synthetic-feminine-v1',
  revision,
  snapshot: { ...visualTrialBody, measurements: { ...visualTrialBody.measurements } },
};
export function avatarKey(avatar: VisualAvatar) {
  return JSON.stringify([
    avatar.version,
    avatar.source,
    avatar.sourceId,
    avatar.revision,
    avatar.snapshot.model,
    avatar.snapshot.form,
    Object.entries(avatar.snapshot.measurements).sort(([a], [b]) => a.localeCompare(b)),
  ]);
}
export function validAvatar(value: unknown): value is VisualAvatar {
  const a = value as VisualAvatar;
  return Boolean(
    a &&
    a.version === 1 &&
    ['engineering', 'saved-measurement', 'order-snapshot'].includes(a.source) &&
    typeof a.sourceId === 'string' &&
    a.sourceId.length > 0 &&
    a.sourceId.length <= 100 &&
    a.revision &&
    JSON.stringify(a.revision) === JSON.stringify(revision) &&
    !snapshotProblem(a.snapshot),
  );
}
export function customerAvatar(
  profile: Profile | undefined,
  measurement: MeasurementVersion | null | undefined,
  garment: Garment,
): { avatar?: VisualAvatar; problem?: string } {
  if (garment !== 'dress')
    return {
      problem:
        'This local template supports dresses only. Keep your original reference for your tailor.',
    };
  if (!profile || !measurement || profile.body_form !== measurement.body_form)
    return {
      problem:
        'Save a matching body model and current measurements before styling. Your order can continue without this preview.',
    };
  if (measurement.body_form !== 'feminine')
    return {
      problem:
        'A template for your selected body model is not available yet. Your reference and order can continue unchanged.',
    };
  const body = snapshot(measurement.values_cm),
    problem = snapshotProblem(body);
  return problem
    ? { problem }
    : {
        avatar: {
          version: 1,
          source: 'saved-measurement',
          sourceId: measurement.id,
          revision,
          snapshot: body,
        },
      };
}
export function orderAvatar(
  order: Order,
  customerId: string,
): { avatar?: VisualAvatar; problem?: string } {
  if (order.customer_id !== customerId)
    return { problem: 'This styling preview is available only for your own request.' };
  if (
    order.garment !== 'dress' ||
    order.customer_context?.body_form !== 'feminine' ||
    !order.measurement_snapshot
  )
    return {
      problem:
        'This order does not have a supported frozen body snapshot. Its original reference remains unchanged.',
    };
  const body = snapshot(order.measurement_snapshot),
    problem = snapshotProblem(body);
  return problem
    ? { problem }
    : {
        avatar: {
          version: 1,
          source: 'order-snapshot',
          sourceId: order.id,
          revision,
          snapshot: body,
        },
      };
}
