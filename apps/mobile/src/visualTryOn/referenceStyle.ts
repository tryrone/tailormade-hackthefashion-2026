/** Offline style-routing policy only. Does not analyse images, deform meshes or approve assets. */
export const styleVocabulary = {
  top: {
    fit: ['fitted', 'regular', 'relaxed', 'oversized', 'other'],
    sleeves: ['none', 'short', 'elbow', 'long', 'other'],
    neckline: ['round', 'v', 'collar', 'strapless', 'halter', 'other'],
    length: ['cropped', 'waist', 'hip', 'tunic', 'other'],
  },
  trousers: {
    fit: ['fitted', 'regular', 'relaxed', 'oversized', 'other'],
    rise: ['low', 'regular', 'high', 'other'],
    leg: ['skinny', 'straight', 'tapered', 'wide', 'flared', 'other'],
    length: ['short', 'cropped', 'ankle', 'full', 'other'],
  },
  dress: {
    fit: ['fitted', 'regular', 'relaxed', 'oversized', 'other'],
    sleeves: ['none', 'short', 'elbow', 'long', 'other'],
    neckline: ['round', 'v', 'collar', 'strapless', 'halter', 'other'],
    silhouette: ['straight', 'a_line', 'flared', 'mermaid', 'other'],
    length: ['mini', 'knee', 'midi', 'ankle', 'floor', 'other'],
  },
  skirt: {
    fit: ['fitted', 'regular', 'relaxed', 'oversized', 'other'],
    rise: ['low', 'regular', 'high', 'other'],
    silhouette: ['straight', 'a_line', 'flared', 'other'],
    length: ['mini', 'knee', 'midi', 'ankle', 'floor', 'other'],
  },
  outerwear: {
    fit: ['fitted', 'regular', 'relaxed', 'oversized', 'other'],
    sleeves: ['none', 'short', 'elbow', 'long', 'other'],
    neckline: ['round', 'v', 'collar', 'other'],
    length: ['cropped', 'waist', 'hip', 'knee', 'ankle', 'other'],
  },
} as const;
export type StyleCategory = keyof typeof styleVocabulary;
export const structuralDetails = [
  'pleats',
  'ruffles',
  'cutouts',
  'asymmetry',
  'sheer',
  'train',
  'layered',
  'other',
] as const;
type Structure = (typeof structuralDetails)[number];
export type StyleObservation = {
  value: string | null;
  source: 'unknown' | 'reference-observation' | 'user-edit';
};
export type ReferenceStyle = {
  version: 1;
  referenceHash: string;
  category: StyleCategory;
  features: Record<string, StyleObservation>;
  /** null = not established; [] = no special visible construction identified. */
  structures: Structure[] | null;
  /** Review of this exact source/description; never inferred from a model's confidence. */
  reviewed: boolean;
};
/** Trusted, authored exact style variant. Each combination needs its own validation. */
export type StyleVariant = {
  id: string;
  assetHash: string;
  category: StyleCategory;
  features: Record<string, string>;
  structures: Structure[];
};
const hash = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));
const exact = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).sort().join('|') === [...keys].sort().join('|');
function validStructures(value: unknown): value is Structure[] {
  return (
    Array.isArray(value) &&
    value.length <= structuralDetails.length &&
    new Set(value).size === value.length &&
    value.every((v) => structuralDetails.includes(v))
  );
}
function categoryVocabulary(category: unknown): Record<string, readonly string[]> | null {
  return typeof category === 'string' && Object.hasOwn(styleVocabulary, category)
    ? styleVocabulary[category as StyleCategory]
    : null;
}
export function validReferenceStyle(value: unknown): value is ReferenceStyle {
  if (
    !record(value) ||
    !exact(value, ['version', 'referenceHash', 'category', 'features', 'structures', 'reviewed']) ||
    value.version !== 1 ||
    !hash(value.referenceHash) ||
    typeof value.reviewed !== 'boolean'
  )
    return false;
  const vocabulary = categoryVocabulary(value.category);
  const features = value.features;
  if (!vocabulary || !record(features) || !exact(features, Object.keys(vocabulary))) return false;
  if (value.structures !== null && !validStructures(value.structures)) return false;
  return Object.entries(vocabulary).every(([key, choices]) => {
    const observation = features[key];
    return (
      record(observation) &&
      exact(observation, ['value', 'source']) &&
      (observation.value === null
        ? observation.source === 'unknown'
        : typeof observation.value === 'string' &&
          choices.includes(observation.value) &&
          typeof observation.source === 'string' &&
          ['reference-observation', 'user-edit'].includes(observation.source))
    );
  });
}
export function unknownReferenceStyle(
  referenceHash: string,
  category: StyleCategory,
): ReferenceStyle {
  const vocabulary = categoryVocabulary(category);
  if (!hash(referenceHash) || !vocabulary) throw new Error('Invalid reference style identity.');
  return {
    version: 1,
    referenceHash,
    category,
    features: Object.fromEntries(
      Object.keys(vocabulary).map((key) => [key, { value: null, source: 'unknown' }]),
    ),
    structures: null,
    reviewed: false,
  };
}
/** Any correction invalidates review; source replacement must start with unknownReferenceStyle. */
export function editReferenceStyle(
  value: ReferenceStyle,
  change:
    | { kind: 'feature'; key: string; value: string | null }
    | { kind: 'structures'; value: ReferenceStyle['structures'] },
): ReferenceStyle {
  if (!validReferenceStyle(value)) throw new Error('Invalid style description.');
  const next: ReferenceStyle = {
    ...value,
    reviewed: false,
    features: Object.fromEntries(Object.entries(value.features).map(([k, v]) => [k, { ...v }])),
    structures: value.structures === null ? null : [...value.structures],
  };
  if (change.kind === 'feature') {
    if (!Object.hasOwn(next.features, change.key)) throw new Error('Unsupported style feature.');
    next.features[change.key] = {
      value: change.value,
      source: change.value === null ? 'unknown' : 'user-edit',
    };
  } else next.structures = change.value === null ? null : [...change.value];
  if (!validReferenceStyle(next)) throw new Error('Unsupported style correction.');
  return next;
}
export function reviewReferenceStyle(value: ReferenceStyle, expectedReferenceHash: string) {
  if (
    !validReferenceStyle(value) ||
    value.referenceHash !== expectedReferenceHash ||
    Object.values(value.features).some((o) => o.value === null) ||
    value.structures === null
  )
    throw new Error('Describe the visible item or keep uncertain details unknown.');
  return { ...value, reviewed: true };
}
function validVariant(value: unknown): value is StyleVariant {
  if (
    !record(value) ||
    !exact(value, ['id', 'assetHash', 'category', 'features', 'structures']) ||
    typeof value.id !== 'string' ||
    !/^[a-z0-9][a-z0-9_-]{0,95}$/.test(value.id) ||
    !hash(value.assetHash) ||
    !validStructures(value.structures) ||
    value.structures.includes('other')
  )
    return false;
  const vocabulary = categoryVocabulary(value.category);
  const features = value.features;
  return Boolean(
    vocabulary &&
    record(features) &&
    exact(features, Object.keys(vocabulary)) &&
    Object.entries(vocabulary).every(
      ([key, choices]) =>
        typeof features[key] === 'string' &&
        features[key] !== 'other' &&
        choices.includes(features[key]),
    ),
  );
}
export type StyleMatch = {
  status: 'invalid' | 'needs-details' | 'needs-review' | 'no-style-match' | 'style-match-only';
  unresolved: string[];
  candidates: { id: string; assetHash: string }[];
};
/** No nearest-template fallback. A match must still pass wardrobeProblem and geometry gates. */
export function matchReferenceStyle(
  value: unknown,
  expectedReferenceHash: string,
  variants: readonly StyleVariant[],
): StyleMatch {
  const invalid: StyleMatch = { status: 'invalid', unresolved: [], candidates: [] };
  if (
    !validReferenceStyle(value) ||
    !hash(expectedReferenceHash) ||
    value.referenceHash !== expectedReferenceHash ||
    !Array.isArray(variants) ||
    variants.length > 512 ||
    variants.some((v) => !validVariant(v)) ||
    new Set(variants.map((v) => v.id)).size !== variants.length
  )
    return invalid;
  const unresolved = Object.keys(value.features).filter(
    (key) => value.features[key].value === null,
  );
  if (value.structures === null) unresolved.push('structures');
  if (unresolved.length) return { status: 'needs-details', unresolved, candidates: [] };
  const candidates = variants
    .filter(
      (v) =>
        v.category === value.category &&
        Object.keys(value.features).every((key) => v.features[key] === value.features[key].value) &&
        [...v.structures].sort().join('|') === [...value.structures!].sort().join('|'),
    )
    .map(({ id, assetHash }) => ({ id, assetHash }));
  return {
    status: !value.reviewed
      ? 'needs-review'
      : candidates.length
        ? 'style-match-only'
        : 'no-style-match',
    unresolved: [],
    candidates,
  };
}
