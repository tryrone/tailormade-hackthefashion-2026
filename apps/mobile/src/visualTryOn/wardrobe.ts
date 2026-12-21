import generated from './wardrobe-registry.generated.json';
import { validEdits, type PhotoEdits } from './photo';
import { validPlacement, type PhotoPlacement } from './model';
export type WardrobeBody = {
  form: string;
  model: string;
  pose: string;
  units: string;
  snapshotHash: string;
  modelHash: string;
  shapingHash: string;
};
export type WardrobeTemplate = {
  id: string;
  slot: string;
  version: number;
  status: string;
  rights: string;
  assetHash: string;
  body: WardrobeBody;
};
export type WardrobeRegistry = {
  version: number;
  templates: WardrobeTemplate[];
  combinations: { assets: { id: string; hash: string }[]; body: WardrobeBody; status: string }[];
};
export type WardrobeLayer = {
  templateId: string;
  assetHash: string;
  photoHash?: string;
  edits?: PhotoEdits;
  placement?: PhotoPlacement;
};
export const wardrobeRegistry: WardrobeRegistry = generated;
const bodyKeys = [
  'form',
  'model',
  'pose',
  'units',
  'snapshotHash',
  'modelHash',
  'shapingHash',
] as const;
/** Accept only a trusted bundled registry. Test registries do not approve real assets. */
export function wardrobeProblem(
  layers: WardrobeLayer[],
  body: WardrobeBody,
  registry: WardrobeRegistry = wardrobeRegistry,
): string | null {
  if (registry.version !== 1 || !Array.isArray(layers) || !layers.length || layers.length > 4)
    return 'Choose a supported local garment template.';
  const chosen: WardrobeTemplate[] = [];
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') return 'Invalid garment selection.';
    const item = registry.templates.find((t) => t.id === layer.templateId);
    if (!item || item.assetHash !== layer.assetHash) return 'Unknown or changed garment asset.';
    if (!['one_piece', 'top', 'bottom', 'outerwear'].includes(item.slot))
      return 'Unsupported garment category.';
    if (chosen.some((t) => t.slot === item.slot))
      return 'Choose only one garment in each category.';
    chosen.push(item);
    if (
      layer.photoHash !== undefined &&
      (!/^[a-f0-9]{64}$/.test(layer.photoHash) ||
        !validEdits(layer.edits) ||
        !validPlacement(layer.placement!))
    )
      return 'Each garment photo needs its own valid crop, mask and placement.';
    if (
      layer.photoHash === undefined &&
      (layer.edits !== undefined || layer.placement !== undefined)
    )
      return 'Photo edits must identify their source.';
  }
  if (
    chosen.some((t) => t.slot === 'one_piece') &&
    chosen.some((t) => t.slot === 'top' || t.slot === 'bottom')
  )
    return 'A one-piece replaces the top and bottom; this combination is unsupported.';
  for (const item of chosen) {
    if (item.rights !== 'project-owned')
      return 'This registry does not yet contain reviewed licensed assets.';
    if (!body || bodyKeys.some((key) => item.body[key] !== body[key]))
      return 'This garment is not validated for this exact body and pose.';
    if (item.status !== 'approved')
      return 'This template is an engineering candidate and unavailable for customer try-on.';
  }
  if (chosen.length > 1) {
    const key = chosen
      .map((t) => `${t.id}:${t.assetHash}`)
      .sort()
      .join('|');
    if (
      !registry.combinations.some(
        (c) =>
          c.status === 'approved' &&
          c.body &&
          bodyKeys.every((key) => c.body[key] === body[key]) &&
          c.assets
            .map((a) => `${a.id}:${a.hash}`)
            .sort()
            .join('|') === key,
      )
    )
      return 'This exact combination has not passed layering and clearance review.';
  }
  return null;
}
