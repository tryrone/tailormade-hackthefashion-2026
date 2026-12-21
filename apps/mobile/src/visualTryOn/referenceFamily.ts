import { validPanelLayout, type PanelLayout } from './panelPhoto';
import type { StyleVariant } from './referenceStyle';
export type FamilyBody = { id: string; geometryHash: string; enabled: false; positions: string };
export type FamilyAsset = {
  id: string;
  assetHash: string;
  bodyId: string;
  bodyHash: string;
  enabled: false;
  base64: string;
};
export type FamilyTop = FamilyAsset & StyleVariant & { panelLayout: PanelLayout };
export type FamilyPair = {
  bodyId: string;
  bodyHash: string;
  topId: string;
  topHash: string;
  bottomId: string;
  bottomHash: string;
  status: string;
  enabled: false;
};
export type FamilyCatalogue = {
  version: number;
  revision: string;
  enabled: boolean;
  scope: string;
  model: string;
  shaping: string;
  pose: string;
  indices: string;
  bodies: FamilyBody[];
  tops: FamilyTop[];
  bottoms: FamilyAsset[];
  pairs: FamilyPair[];
};
export type FamilyIdentity = {
  catalogueRevision: string;
  bodyId: string;
  bodyHash: string;
  topId: string;
  topHash: string;
  bottomId: string | null;
  bottomHash: string | null;
};
export type FamilyBundle = {
  identity: FamilyIdentity;
  body: { enabled: false; geometryHash: string; positions: string; indices: string };
  top: FamilyTop;
  bottom: FamilyAsset | null;
};
const hash = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v),
  id = (v: unknown) => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/.test(v);
const bytes = (v: unknown, limit: number) =>
  typeof v === 'string' && v.length > 0 && v.length <= limit && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
export function familyIdentityKey(v: FamilyIdentity) {
  return JSON.stringify([
    v.catalogueRevision,
    v.bodyId,
    v.bodyHash,
    v.topId,
    v.topHash,
    v.bottomId,
    v.bottomHash,
  ]);
}
/** Development catalogue resolver only. Never grants wardrobe/customer approval. */
export function resolveFamilySelection(
  c: FamilyCatalogue,
  bodyId: string,
  topId: string,
  topHash: string,
  bottomId: string | null = null,
): FamilyBundle | null {
  if (
    !c ||
    c.version !== 1 ||
    c.enabled !== false ||
    c.scope !== 'known-synthetic-development-only' ||
    c.model !== 'hm08-shaped-v1' ||
    c.shaping !== 'monotone-face-repair-v3' ||
    c.pose !== 'source-static' ||
    !hash(c.revision) ||
    !bytes(c.indices, 300000) ||
    !Array.isArray(c.bodies) ||
    c.bodies.length > 8 ||
    !Array.isArray(c.tops) ||
    c.tops.length > 16 ||
    !Array.isArray(c.bottoms) ||
    c.bottoms.length > 8 ||
    !Array.isArray(c.pairs) ||
    c.pairs.length > 16
  )
    return null;
  if (!id(bodyId) || !id(topId) || !hash(topHash) || (bottomId !== null && !id(bottomId)))
    return null;
  if (
    [c.bodies, c.tops, c.bottoms].some(
      (rows) =>
        rows.some((r) => !r || typeof r !== 'object' || !id(r.id)) ||
        new Set(rows.map((r) => r.id)).size !== rows.length,
    ) ||
    c.pairs.some((p) => !p || typeof p !== 'object')
  )
    return null;
  const body = c.bodies.find((b) => b.id === bodyId),
    top = c.tops.find((t) => t.id === topId && t.assetHash === topHash);
  if (
    !body ||
    body.enabled !== false ||
    !hash(body.geometryHash) ||
    !bytes(body.positions, 300000) ||
    !top ||
    top.enabled !== false ||
    top.bodyId !== bodyId ||
    top.bodyHash !== body.geometryHash ||
    !bytes(top.base64, 1400000) ||
    !validPanelLayout(top.panelLayout) ||
    top.panelLayout.assetHash !== topHash
  )
    return null;
  let bottom: FamilyAsset | null = null;
  if (bottomId !== null) {
    bottom = c.bottoms.find((b) => b.id === bottomId) ?? null;
    if (
      !bottom ||
      bottom.enabled !== false ||
      bottom.bodyId !== bodyId ||
      bottom.bodyHash !== body.geometryHash ||
      !hash(bottom.assetHash) ||
      !bytes(bottom.base64, 1400000)
    )
      return null;
    const matches = c.pairs.filter(
      (p) =>
        p.bodyId === bodyId &&
        p.bodyHash === body.geometryHash &&
        p.topId === topId &&
        p.topHash === topHash &&
        p.bottomId === bottomId &&
        p.bottomHash === bottom!.assetHash &&
        p.enabled === false &&
        p.status === 'geometric-gates-passed-candidate-only',
    );
    if (matches.length !== 1) return null;
  }
  return {
    identity: {
      catalogueRevision: c.revision,
      bodyId,
      bodyHash: body.geometryHash,
      topId,
      topHash,
      bottomId: bottom?.id ?? null,
      bottomHash: bottom?.assetHash ?? null,
    },
    body: {
      enabled: false,
      geometryHash: body.geometryHash,
      positions: body.positions,
      indices: c.indices,
    },
    top,
    bottom,
  };
}
