import type { OutfitPreview } from './outfitPreview.ts';
import { previewProblem } from './outfitPreview.ts';

/** Reconstruction is a separate contract from the bounded illustrative template pipeline. */
export type ReconstructionArtifact = {
  id: string;
  sha256: string;
  media_type: 'image/png' | 'image/jpeg' | 'image/webp' | 'model/gltf-binary' | 'application/json';
  byte_length: number;
};
export type FrozenBodyIdentity = {
  version: 1;
  geometry_sha256: string;
  base_model_sha256: string;
  shaping_revision: string;
  units: 'm';
  up_axis: 'Y';
  pose: 'a_pose';
  /** Column-major model-to-world transform, frozen alongside local body positions/indices. */
  transform: number[];
  snapshot: OutfitPreview;
};
export type ReferenceEvidence = {
  artifact: ReconstructionArtifact;
  view: 'front' | 'back' | 'side' | 'detail' | 'unknown';
};
export type DesignObservation = {
  id: string;
  feature: string;
  value: string;
  reference_ids: string[];
  certainty: 'observed' | 'uncertain' | 'inferred';
};
export type DesignEdit = { feature: string; value: string; observation_id: string | null };
export type ReconstructionRequest = {
  version: 1;
  body: FrozenBodyIdentity;
  references: ReferenceEvidence[];
  observations: DesignObservation[];
  edits: DesignEdit[];
  assumptions: string[];
};
export type ReconstructionProvider = {
  id: 'garment_particles' | 'aipparel' | 'chatgarment' | 'captured' | 'fixture';
  execution: 'not_run' | 'local_inference' | 'captured_inference' | 'fixture';
  /** Preserve whether a person corrected construction/appearance after inference. */
  assistance: 'automatic' | 'operator_assisted';
  code_revision: string;
  model_revision: string;
  weights_sha256: string | null;
  configuration_sha256: string;
  seed: number | null;
  /** A code licence is not permission to use weights, datasets or simulation dependencies. */
  licences: Record<
    'code' | 'weights' | 'data' | 'dependencies',
    'pending' | 'cleared' | 'restricted'
  >;
};
export type GarmentIntent = {
  openings: { id: string; kind: 'neckline' | 'armhole' | 'sleeve' | 'hem' | 'closure' | 'other' }[];
  landmarks: {
    id: string;
    position_m: [number, number, number];
    source: 'observed' | 'inferred';
  }[];
  dimensions: { name: string; value_m: number; source: 'observed' | 'user' | 'inferred' }[];
  ease_m: number | null;
};
export type PatternGeometry = {
  kind: 'sewing_pattern';
  /** Metre-space flat rest panels. These must drive simulation, not a prewrapped rest metric. */
  panels: {
    id: string;
    vertices_m: [number, number][];
    /** Initial subset: straight edges only; curves must not be silently approximated. */
    edges: [number, number][];
    /**
     * Embed [x,y] as [x,y,0], apply active Euler XYZ (Rz @ Ry @ Rx), then translate.
     * No scaling: rest coordinates stay in metres. Null requires placement before fitting.
     */
    placement: {
      translation_m: [number, number, number];
      rotation_xyz_rad: [number, number, number];
    } | null;
  }[];
  seams: {
    a: { panel: string; edge: number };
    b: { panel: string; edge: number };
    reverse: boolean;
  }[];
};
export type MeshGeometry = {
  kind: 'garment_mesh';
  garment_only: true;
  asset: ReconstructionArtifact;
  rest_shape: 'unknown' | 'draped_surface';
};
export type ReconstructionAppearance = {
  masks: { reference_id: string; artifact: ReconstructionArtifact }[];
  uv: 'absent' | 'present';
  textures: {
    channel: 'base_colour' | 'normal' | 'roughness';
    artifact: ReconstructionArtifact;
    reference_ids: string[];
  }[];
  base_colour: [number, number, number];
  roughness: number;
  fabric_assumption: string;
  inferred_back: boolean;
};
export type ReconstructionQuality = {
  topology: 'pending' | 'pass' | 'fail';
  body_preservation: 'pending' | 'pass' | 'fail';
  clipping: 'pending' | 'pass' | 'fail';
  drape: 'pending' | 'pass' | 'fail';
  reference_likeness: 'pending' | 'pass' | 'fail';
  visual_review: 'pending' | 'pass' | 'fail';
  measured_fit: false;
};
export type ReconstructionResult = {
  version: 1;
  status: 'blocked' | 'unsupported' | 'failed' | 'review';
  request: ReconstructionRequest;
  provider: ReconstructionProvider;
  geometry: PatternGeometry | MeshGeometry | null;
  intent: GarmentIntent;
  appearance: ReconstructionAppearance;
  quality: ReconstructionQuality;
  uncertainty: string[];
  diagnostics: {
    stage: 'input' | 'provider' | 'pattern' | 'fitting' | 'appearance' | 'export' | 'validation';
    code: string;
  }[];
};
export type ReconstructedGarmentManifest = {
  version: 3;
  mode: 'reconstructed_snapshot';
  /** SHA-256 of canonical sorted-key JSON for the complete frozen ReconstructionRequest. */
  request_sha256: string;
  body: FrozenBodyIdentity;
  references: ReferenceEvidence[];
  provider: ReconstructionProvider;
  geometry_kind: 'sewing_pattern' | 'garment_mesh';
  intent: GarmentIntent;
  appearance: ReconstructionAppearance;
  quality: ReconstructionQuality;
  uncertainty: string[];
};

type Obj = Record<string, unknown>;
const hash = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const id = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(v);
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function object(v: unknown, keys: string[]): Obj {
  check(v && typeof v === 'object' && !Array.isArray(v), 'Expected a declarative object.');
  const o = v as Obj;
  check(
    Object.keys(o).sort().join() === [...keys].sort().join(),
    'Unexpected reconstruction fields.',
  );
  return o;
}
function list(v: unknown, max: number, min = 0): unknown[] {
  check(
    Array.isArray(v) && v.length >= min && v.length <= max,
    'Reconstruction list budget exceeded.',
  );
  return v;
}
function text(v: unknown, max = 1000): asserts v is string {
  check(
    typeof v === 'string' &&
      v.trim().length > 0 &&
      v.length <= max &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v),
    'Invalid reconstruction text.',
  );
}
function finite(v: unknown, min: number, max: number): asserts v is number {
  check(
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max,
    'Invalid reconstruction numeric value.',
  );
}
function choice(v: unknown, values: readonly unknown[]) {
  check(values.includes(v), 'Unsupported reconstruction value.');
}
function strings(v: unknown, max = 32) {
  for (const s of list(v, max)) text(s);
}
function unique(v: string[]) {
  check(new Set(v).size === v.length, 'Duplicate reconstruction identifiers.');
}
function validateArtifact(value: unknown): ReconstructionArtifact {
  const a = object(value, ['id', 'sha256', 'media_type', 'byte_length']);
  check(id(a.id) && hash(a.sha256), 'Invalid artifact identity.');
  choice(a.media_type, [
    'image/png',
    'image/jpeg',
    'image/webp',
    'model/gltf-binary',
    'application/json',
  ]);
  check(Number.isInteger(a.byte_length), 'Invalid artifact byte length.');
  finite(
    a.byte_length,
    1,
    a.media_type === 'model/gltf-binary' ? 10 * 1024 * 1024 : 8 * 1024 * 1024,
  );
  return value as ReconstructionArtifact;
}
/** Validate the identity metadata; callers independently hash the supplied geometry bytes. */
export function validateFrozenBody(value: unknown): FrozenBodyIdentity {
  const b = object(value, [
    'version',
    'geometry_sha256',
    'base_model_sha256',
    'shaping_revision',
    'units',
    'up_axis',
    'pose',
    'transform',
    'snapshot',
  ]);
  check(
    b.version === 1 &&
      hash(b.geometry_sha256) &&
      hash(b.base_model_sha256) &&
      (id(b.shaping_revision) ||
        (typeof b.shaping_revision === 'string' &&
          /^sha256:[a-f0-9]{64}$/.test(b.shaping_revision))),
    'Invalid frozen body provenance.',
  );
  check(
    b.units === 'm' && b.up_axis === 'Y' && b.pose === 'a_pose',
    'Unsupported body coordinates or pose.',
  );
  const t = list(b.transform, 16, 16);
  t.forEach((n) => finite(n, -100, 100));
  check(
    t[3] === 0 && t[7] === 0 && t[11] === 0 && t[15] === 1,
    'Expected an affine body transform.',
  );
  const det =
    (t[0] as number) *
      ((t[5] as number) * (t[10] as number) - (t[9] as number) * (t[6] as number)) -
    (t[4] as number) *
      ((t[1] as number) * (t[10] as number) - (t[9] as number) * (t[2] as number)) +
    (t[8] as number) * ((t[1] as number) * (t[6] as number) - (t[5] as number) * (t[2] as number));
  check(Math.abs(det) > 1e-9, 'Body transform must be invertible.');
  const s = object(b.snapshot, [
    'version',
    'model',
    'form',
    'garment',
    'fit',
    'colour',
    'measurements',
  ]);
  check(
    s.version === 1 &&
      s.model === 'hm08-shaped-v1' &&
      ['masculine', 'feminine'].includes(s.form as string) &&
      s.garment === 'dress',
    'Unsupported frozen body snapshot.',
  );
  choice(s.fit, ['fitted', 'regular', 'relaxed', 'oversized']);
  choice(s.colour, ['charcoal', 'cream', 'terracotta', 'navy', 'sage', 'white']);
  check(
    s.measurements && typeof s.measurements === 'object' && !Array.isArray(s.measurements),
    'Invalid body measurements.',
  );
  const measurements = s.measurements as Obj;
  check(Object.keys(measurements).length <= 19, 'Body measurement budget exceeded.');
  const allowed = [
    'height',
    'neck',
    'chest',
    'waist',
    'abdomen',
    'hip',
    'shoulder',
    'back',
    'sleeve',
    'upperArm',
    'wrist',
    'thigh',
    'knee',
    'calf',
    'ankle',
    'inseam',
    'outseam',
    'crotch',
    'foot',
  ];
  for (const [key, n] of Object.entries(measurements)) {
    check(allowed.includes(key), 'Unknown body measurement.');
    finite(n, 1, 300);
  }
  check(!previewProblem(measurements, 'dress'), 'Unsupported or incomplete body measurements.');
  return value as FrozenBodyIdentity;
}
function validateReferences(value: unknown): ReferenceEvidence[] {
  const refs = list(value, 8, 1).map((r) => {
    const x = object(r, ['artifact', 'view']);
    const a = validateArtifact(x.artifact);
    check(a.media_type.startsWith('image/'), 'Reference must be an image.');
    choice(x.view, ['front', 'back', 'side', 'detail', 'unknown']);
    return r as ReferenceEvidence;
  });
  unique(refs.map((r) => r.artifact.id));
  return refs;
}
export function validateReconstructionRequest(value: unknown): ReconstructionRequest {
  const r = object(value, [
    'version',
    'body',
    'references',
    'observations',
    'edits',
    'assumptions',
  ]);
  check(r.version === 1, 'Unsupported reconstruction request version.');
  validateFrozenBody(r.body);
  const refs = new Set(validateReferences(r.references).map((x) => x.artifact.id));
  const observations = list(r.observations, 128).map((v) => {
    const o = object(v, ['id', 'feature', 'value', 'reference_ids', 'certainty']);
    check(id(o.id), 'Invalid observation identity.');
    text(o.feature, 96);
    text(o.value);
    const references = list(o.reference_ids, 8, 1);
    references.forEach((x) => check(refs.has(x as string), 'Unknown observation reference.'));
    unique(references as string[]);
    choice(o.certainty, ['observed', 'uncertain', 'inferred']);
    return v as DesignObservation;
  });
  unique(observations.map((o) => o.id));
  for (const v of list(r.edits, 128)) {
    const e = object(v, ['feature', 'value', 'observation_id']);
    text(e.feature, 96);
    text(e.value);
    check(
      e.observation_id === null || observations.some((o) => o.id === e.observation_id),
      'Edit must reference an existing observation.',
    );
  }
  strings(r.assumptions);
  return value as ReconstructionRequest;
}
function validateProvider(value: unknown): ReconstructionProvider {
  const p = object(value, [
    'id',
    'execution',
    'assistance',
    'code_revision',
    'model_revision',
    'weights_sha256',
    'configuration_sha256',
    'seed',
    'licences',
  ]);
  choice(p.id, ['garment_particles', 'aipparel', 'chatgarment', 'captured', 'fixture']);
  choice(p.execution, ['not_run', 'local_inference', 'captured_inference', 'fixture']);
  choice(p.assistance, ['automatic', 'operator_assisted']);
  text(p.code_revision, 128);
  text(p.model_revision, 128);
  check(
    (p.weights_sha256 === null || hash(p.weights_sha256)) && hash(p.configuration_sha256),
    'Invalid provider hashes.',
  );
  check(
    p.seed === null || (Number.isSafeInteger(p.seed) && (p.seed as number) >= 0),
    'Invalid inference seed.',
  );
  const licences = object(p.licences, ['code', 'weights', 'data', 'dependencies']);
  Object.values(licences).forEach((v) => choice(v, ['pending', 'cleared', 'restricted']));
  check(p.id !== 'fixture' || p.execution === 'fixture', 'Fixtures must be labelled as fixtures.');
  return value as ReconstructionProvider;
}
function validateIntent(value: unknown) {
  const i = object(value, ['openings', 'landmarks', 'dimensions', 'ease_m']);
  const openings = list(i.openings, 64).map((v) => {
    const o = object(v, ['id', 'kind']);
    check(id(o.id), 'Invalid opening identity.');
    choice(o.kind, ['neckline', 'armhole', 'sleeve', 'hem', 'closure', 'other']);
    return o.id as string;
  });
  unique(openings);
  const landmarks = list(i.landmarks, 128).map((v) => {
    const l = object(v, ['id', 'position_m', 'source']);
    check(id(l.id), 'Invalid landmark identity.');
    list(l.position_m, 3, 3).forEach((n) => finite(n, -4, 4));
    choice(l.source, ['observed', 'inferred']);
    return l.id as string;
  });
  unique(landmarks);
  for (const v of list(i.dimensions, 64)) {
    const d = object(v, ['name', 'value_m', 'source']);
    text(d.name, 96);
    finite(d.value_m, 0.001, 10);
    choice(d.source, ['observed', 'user', 'inferred']);
  }
  if (i.ease_m !== null) finite(i.ease_m, -0.3, 1);
}
/** Validate only the initial straight-edge pattern subset; null placements still require fitting arrangement. */
export function validatePatternGeometry(value: unknown): PatternGeometry {
  validateGeometry(value);
  check((value as Obj).kind === 'sewing_pattern', 'Expected a straight-edge sewing pattern.');
  return value as PatternGeometry;
}
function validateGeometry(value: unknown) {
  const g = value as Obj;
  check(g && typeof g === 'object', 'Missing garment geometry.');
  if (g.kind === 'garment_mesh') {
    object(g, ['kind', 'garment_only', 'asset', 'rest_shape']);
    check(
      g.garment_only === true && validateArtifact(g.asset).media_type === 'model/gltf-binary',
      'Only separate garment GLB meshes are supported.',
    );
    choice(g.rest_shape, ['unknown', 'draped_surface']);
    return;
  }
  object(g, ['kind', 'panels', 'seams']);
  check(g.kind === 'sewing_pattern', 'Unsupported garment representation.');
  let vertices = 0;
  const panels = new Map<string, unknown[]>();
  for (const v of list(g.panels, 64, 1)) {
    const p = object(v, ['id', 'vertices_m', 'edges', 'placement']);
    check(id(p.id) && !panels.has(p.id as string), 'Invalid or duplicate panel.');
    const points = list(p.vertices_m, 4096, 3);
    vertices += points.length;
    check(vertices <= 32768, 'Pattern vertex budget exceeded.');
    points.forEach((point) => list(point, 2, 2).forEach((n) => finite(n, -10, 10)));
    if (p.placement !== null) {
      const placement = object(p.placement, ['translation_m', 'rotation_xyz_rad']);
      list(placement.translation_m, 3, 3).forEach((n) => finite(n, -10, 10));
      list(placement.rotation_xyz_rad, 3, 3).forEach((n) => finite(n, -2 * Math.PI, 2 * Math.PI));
    }
    const edges = list(p.edges, 4096, 3);
    const seen = new Set<string>();
    for (const e of edges) {
      const indices = list(e, 2, 2);
      check(
        indices.every(
          (n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < points.length,
        ) && indices[0] !== indices[1],
        'Invalid pattern edge.',
      );
      const key = [...indices].sort().join();
      check(!seen.has(key), 'Duplicate pattern edge.');
      seen.add(key);
    }
    panels.set(p.id as string, edges);
  }
  const sewn = new Set<string>();
  for (const v of list(g.seams, 4096)) {
    const s = object(v, ['a', 'b', 'reverse']);
    check(typeof s.reverse === 'boolean', 'Invalid seam orientation.');
    const keys = [s.a, s.b].map((v) => {
      const e = object(v, ['panel', 'edge']);
      const edges = panels.get(e.panel as string);
      check(
        edges &&
          Number.isInteger(e.edge) &&
          (e.edge as number) >= 0 &&
          (e.edge as number) < edges.length,
        'Seam references missing panel/edge.',
      );
      return `${e.panel}:${e.edge}`;
    });
    check(
      keys[0] !== keys[1] && keys.every((k) => !sewn.has(k)),
      'Pattern edge is sewn more than once.',
    );
    keys.forEach((k) => sewn.add(k));
  }
}
function validateAppearance(value: unknown, refs: ReferenceEvidence[]) {
  const a = object(value, [
    'masks',
    'uv',
    'textures',
    'base_colour',
    'roughness',
    'fabric_assumption',
    'inferred_back',
  ]);
  const ids = new Set(refs.map((r) => r.artifact.id));
  for (const v of list(a.masks, 8)) {
    const m = object(v, ['reference_id', 'artifact']);
    check(ids.has(m.reference_id as string), 'Mask references unknown image.');
    check(
      validateArtifact(m.artifact).media_type === 'image/png',
      'Segmentation mask must be PNG.',
    );
  }
  choice(a.uv, ['absent', 'present']);
  const channels: string[] = [];
  for (const v of list(a.textures, 3)) {
    const t = object(v, ['channel', 'artifact', 'reference_ids']);
    choice(t.channel, ['base_colour', 'normal', 'roughness']);
    channels.push(t.channel as string);
    check(
      ['image/png', 'image/jpeg'].includes(validateArtifact(t.artifact).media_type),
      'Texture must be PNG/JPEG.',
    );
    list(t.reference_ids, 8).forEach((r) =>
      check(ids.has(r as string), 'Texture references unknown image.'),
    );
  }
  unique(channels);
  check(!channels.length || a.uv === 'present', 'Textures require UVs.');
  list(a.base_colour, 3, 3).forEach((n) => finite(n, 0, 1));
  finite(a.roughness, 0, 1);
  text(a.fabric_assumption);
  check(typeof a.inferred_back === 'boolean', 'Invalid back inference disclosure.');
  check(
    refs.some((r) => r.view === 'back') || a.inferred_back === true,
    'Unseen back must be labelled inferred.',
  );
}
function validateQuality(value: unknown) {
  const q = object(value, [
    'topology',
    'body_preservation',
    'clipping',
    'drape',
    'reference_likeness',
    'visual_review',
    'measured_fit',
  ]);
  for (const [key, v] of Object.entries(q))
    if (key !== 'measured_fit') choice(v, ['pending', 'pass', 'fail']);
  check(q.measured_fit === false, 'Visual reconstruction does not establish measured fit.');
}
export function validateReconstructionResult(value: unknown): ReconstructionResult {
  const r = object(value, [
    'version',
    'status',
    'request',
    'provider',
    'geometry',
    'intent',
    'appearance',
    'quality',
    'uncertainty',
    'diagnostics',
  ]);
  check(r.version === 1, 'Unsupported reconstruction result version.');
  choice(r.status, ['blocked', 'unsupported', 'failed', 'review']);
  const request = validateReconstructionRequest(r.request);
  const provider = validateProvider(r.provider);
  if (r.geometry !== null) validateGeometry(r.geometry);
  validateIntent(r.intent);
  validateAppearance(r.appearance, request.references);
  validateQuality(r.quality);
  strings(r.uncertainty);
  for (const v of list(r.diagnostics, 32)) {
    const d = object(v, ['stage', 'code']);
    choice(d.stage, [
      'input',
      'provider',
      'pattern',
      'fitting',
      'appearance',
      'export',
      'validation',
    ]);
    check(
      typeof d.code === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(d.code),
      'Use a bounded sanitized diagnostic code.',
    );
  }
  if (r.status === 'review') {
    check(
      r.geometry !== null &&
        ['local_inference', 'captured_inference'].includes(provider.execution) &&
        provider.id !== 'fixture' &&
        provider.weights_sha256 !== null,
      'A reconstruction candidate requires real recorded inference and geometry.',
    );
  } else {
    check(
      (r.diagnostics as unknown[]).length > 0,
      'Non-successful reconstruction requires a diagnostic.',
    );
  }
  return value as ReconstructionResult;
}
export function validateReconstructedManifest(value: unknown): ReconstructedGarmentManifest {
  const m = object(value, [
    'version',
    'mode',
    'request_sha256',
    'body',
    'references',
    'provider',
    'geometry_kind',
    'intent',
    'appearance',
    'quality',
    'uncertainty',
  ]);
  check(
    m.version === 3 && m.mode === 'reconstructed_snapshot',
    'Unsupported reconstruction manifest.',
  );
  check(hash(m.request_sha256), 'Invalid reconstruction request hash.');
  validateFrozenBody(m.body);
  const refs = validateReferences(m.references);
  const provider = validateProvider(m.provider);
  check(
    ['local_inference', 'captured_inference'].includes(provider.execution) &&
      provider.id !== 'fixture' &&
      provider.weights_sha256 !== null,
    'A reconstructed asset requires real recorded inference.',
  );
  choice(m.geometry_kind, ['sewing_pattern', 'garment_mesh']);
  validateIntent(m.intent);
  validateAppearance(m.appearance, refs);
  validateQuality(m.quality);
  strings(m.uncertainty);
  return value as ReconstructedGarmentManifest;
}
/** Compare all immutable identity inputs, independent of object key ordering. */
export function reconstructionBodyProblem(
  actual: FrozenBodyIdentity,
  expected: FrozenBodyIdentity,
): string | null {
  try {
    validateFrozenBody(actual);
    validateFrozenBody(expected);
  } catch {
    return 'Invalid frozen body identity.';
  }
  return stable(actual) === stable(expected)
    ? null
    : 'This garment belongs to a different frozen body geometry, measurements, pose or transform.';
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((value as Obj)[k])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
