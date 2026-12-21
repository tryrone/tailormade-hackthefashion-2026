import { measurements, type MeasurementKey, type MeasurementValues } from './measurements.ts';

/** Separate from immutable, garment-specific OutfitPreview v1 order snapshots. */
export type AvatarBodySnapshot = {
  version: 1;
  kind: 'avatar-body';
  model: 'hm08-shaped-v1';
  mapping: 'approximate-v1';
  form: 'masculine' | 'feminine';
  measurements: MeasurementValues & { height: number };
  missing: MeasurementKey[];
  unmapped: MeasurementKey[];
};
export type AvatarBodyIssue = {
  field: string;
  code: 'missing' | 'invalid' | 'outside-preview-range' | 'inconsistent';
};
export type AvatarBodyResult =
  | { status: 'ready'; snapshot: AvatarBodySnapshot }
  | { status: 'missing' | 'unsupported'; issues: AvatarBodyIssue[] };

// These saved values are retained in the body identity, but the current body-only
// renderer does not use them. They must never be presented as measured geometry.
const unmapped = new Set<MeasurementKey>(['back', 'wrist', 'outseam', 'crotch', 'foot']);
// A fixed torso/upper-body minimum avoids a mostly generic height-only avatar.
// This is deliberately independent of garment, unlike order requirements.
export const avatarBodyRequired = [
  'height',
  'neck',
  'chest',
  'waist',
  'abdomen',
  'hip',
  'shoulder',
  'upperArm',
] as const satisfies readonly MeasurementKey[];
const previewRanges: Partial<Record<MeasurementKey, readonly [number, number]>> = {
  height: [140, 210],
  neck: [28, 50],
  chest: [70, 140],
  waist: [55, 130],
  abdomen: [60, 140],
  hip: [75, 145],
  shoulder: [32, 58],
  back: [30, 60],
  sleeve: [42, 80],
  upperArm: [20, 50],
  wrist: [12, 28],
  thigh: [38, 85],
  knee: [26, 55],
  calf: [25, 55],
  ankle: [16, 36],
  inseam: [55, 100],
  outseam: [75, 125],
  crotch: [18, 40],
};

/**
 * Validate every supplied field, never filter by garment or invent missing values.
 * Ready means eligible for the approximate renderer, not measured-body accuracy.
 * The capture renderer separately rejects model-dependent scale clamps.
 */
export function createAvatarBodySnapshot(values: unknown, form: unknown): AvatarBodyResult {
  if (!values || typeof values !== 'object' || Array.isArray(values))
    return { status: 'unsupported', issues: [{ field: 'measurements', code: 'invalid' }] };
  const source = values as Record<string, unknown>,
    issues: AvatarBodyIssue[] = [],
    validated: MeasurementValues = {};
  if (form !== 'masculine' && form !== 'feminine')
    issues.push({ field: 'body_form', code: form == null ? 'missing' : 'invalid' });
  for (const [field, value] of Object.entries(source)) {
    if (!Object.prototype.hasOwnProperty.call(measurements, field)) {
      issues.push({ field, code: 'invalid' });
      continue;
    }
    // An absent optional field is explicit in missing, not converted to a default.
    if (value === undefined) continue;
    const key = field as MeasurementKey,
      range = previewRanges[key];
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value <= 0 ||
      value > measurements[key][3]
    )
      issues.push({ field, code: 'invalid' });
    else if (range && (value < range[0] || value > range[1]))
      issues.push({ field, code: 'outside-preview-range' });
    else validated[key] = value;
  }
  for (const field of avatarBodyRequired)
    if (source[field] === undefined) issues.push({ field, code: 'missing' });
  if (validated.inseam && validated.outseam && validated.inseam >= validated.outseam - 10)
    issues.push({ field: 'inseam', code: 'inconsistent' });
  if (issues.length)
    return {
      status: issues.some((issue) => issue.code !== 'missing') ? 'unsupported' : 'missing',
      issues,
    };

  // Catalog order gives a stable body identity regardless of object insertion order.
  const keys = Object.keys(measurements) as MeasurementKey[],
    included = keys.filter((key) => validated[key] !== undefined);
  return {
    status: 'ready',
    snapshot: {
      version: 1,
      kind: 'avatar-body',
      model: 'hm08-shaped-v1',
      mapping: 'approximate-v1',
      form: form as AvatarBodySnapshot['form'],
      measurements: Object.fromEntries(
        included.map((key) => [key, validated[key]]),
      ) as AvatarBodySnapshot['measurements'],
      missing: keys.filter((key) => validated[key] === undefined),
      unmapped: included.filter((key) => unmapped.has(key)),
    },
  };
}

/** Exact render identity for both new requests and recovery. Never a fit certificate. */
export function avatarBodyBinding(snapshot: AvatarBodySnapshot, rendererHash: string) {
  return { version: 1, kind: 'avatar-render-v1', renderer_hash: rendererHash, snapshot } as const;
}
