import { validEdits, type PhotoEdits, type PhotoMetadata, type Point } from './photo';
import { validPlacement, type PhotoPlacement } from './model';
export const photoPanels = ['torso', 'viewer_left_sleeve', 'viewer_right_sleeve'] as const;
export type PhotoPanel = (typeof photoPanels)[number];
export type PanelLayout = {
  version: 1;
  assetHash: string;
  regions: Record<PhotoPanel, { quad: Point[]; clip: Point[] }>;
};
export type PanelAssignment = { edits: PhotoEdits; placement: PhotoPlacement };
export type PanelPhoto = {
  version: 1;
  referenceHash: string;
  normalizedHash: string;
  assetHash: string;
  panels: Record<PhotoPanel, PanelAssignment | null>;
};
const hash = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const record = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: Record<string, any>, keys: readonly string[]) =>
  Object.keys(v).sort().join('|') === [...keys].sort().join('|');
const area = (points: Point[]) =>
  Math.abs(
    points.reduce(
      (s, p, i) =>
        s + p.x * points[(i + 1) % points.length].y - p.y * points[(i + 1) % points.length].x,
      0,
    ),
  ) / 2;
const polygon = (v: unknown): v is Point[] =>
  Array.isArray(v) &&
  v.length >= 3 &&
  v.length <= 64 &&
  v.every(
    (p) =>
      record(p) &&
      exact(p, ['x', 'y']) &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      p.x >= 0 &&
      p.x <= 1 &&
      p.y >= 0 &&
      p.y <= 1,
  ) &&
  area(v) > 0.000001;
const convexQuad = (q: Point[]) => {
  const crosses = q.map((a, i) => {
    const b = q[(i + 1) % 4],
      c = q[(i + 2) % 4];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  });
  return crosses.every((n) => n > 1e-7) || crosses.every((n) => n < -1e-7);
};
export function validPanelLayout(value: unknown): value is PanelLayout {
  if (
    !record(value) ||
    !exact(value, ['version', 'assetHash', 'regions']) ||
    value.version !== 1 ||
    !hash(value.assetHash) ||
    !record(value.regions) ||
    !exact(value.regions, photoPanels)
  )
    return false;
  return photoPanels.every((id) => {
    const r = value.regions[id];
    return (
      record(r) &&
      exact(r, ['quad', 'clip']) &&
      polygon(r.quad) &&
      r.quad.length === 4 &&
      convexQuad(r.quad) &&
      polygon(r.clip)
    );
  });
}
export function emptyPanelPhoto(
  metadata: Pick<PhotoMetadata, 'sourceHash' | 'normalizedHash'>,
  assetHash: string,
): PanelPhoto {
  if (!hash(metadata.sourceHash) || !hash(metadata.normalizedHash) || !hash(assetHash))
    throw Error('Invalid panel photo identity');
  return {
    version: 1,
    referenceHash: metadata.sourceHash,
    normalizedHash: metadata.normalizedHash,
    assetHash,
    panels: { torso: null, viewer_left_sleeve: null, viewer_right_sleeve: null },
  };
}
export function panelPhotoProblem(
  value: unknown,
  metadata: Pick<PhotoMetadata, 'sourceHash' | 'normalizedHash'>,
  layout: PanelLayout,
): string | null {
  if (
    !validPanelLayout(layout) ||
    !record(value) ||
    !exact(value, ['version', 'referenceHash', 'normalizedHash', 'assetHash', 'panels']) ||
    value.version !== 1 ||
    !hash(metadata.sourceHash) ||
    !hash(metadata.normalizedHash) ||
    value.referenceHash !== metadata.sourceHash ||
    value.normalizedHash !== metadata.normalizedHash ||
    value.assetHash !== layout.assetHash
  )
    return 'Panel edits belong to a different reference, normalized frame or garment.';
  if (!record(value.panels) || !exact(value.panels, photoPanels))
    return 'Unsupported panel assignment.';
  for (const id of photoPanels) {
    const p = value.panels[id];
    if (p === null) continue;
    if (
      !record(p) ||
      !exact(p, ['edits', 'placement']) ||
      !validEdits(p.edits) ||
      !polygon(p.edits.polygon) ||
      !validPlacement(p.placement)
    )
      return 'Outline a visible garment region and choose a valid panel placement.';
  }
  return null;
}
