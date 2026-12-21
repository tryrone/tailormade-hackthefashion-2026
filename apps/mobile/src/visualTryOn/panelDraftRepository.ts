import { familyIdentityKey, type FamilyBundle, type FamilyIdentity } from './referenceFamily';
import { panelPhotoProblem, type PanelPhoto } from './panelPhoto';
import type { PhotoMetadata } from './photo';
export type PanelEditDraft = {
  version: 1;
  kind: 'local_development_panel_edits';
  selection: FamilyIdentity;
  mapping: PanelPhoto;
};
export type PanelEditIO = {
  read: (owner: string) => Promise<unknown | null>;
  write: (owner: string, value: PanelEditDraft) => Promise<void>;
  remove: (owner: string) => Promise<void>;
};
const ownerProblem = (owner: string) => !/^[a-zA-Z0-9_-]{1,80}$/.test(owner);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
function draftProblem(value: unknown, bundle: FamilyBundle, metadata: PhotoMetadata) {
  const v = value as PanelEditDraft;
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).sort().join() !== 'kind,mapping,selection,version' ||
    v.version !== 1 ||
    v.kind !== 'local_development_panel_edits' ||
    !v.selection ||
    Object.keys(v.selection).sort().join() !==
      'bodyHash,bodyId,bottomHash,bottomId,catalogueRevision,topHash,topId' ||
    familyIdentityKey(v.selection) !== familyIdentityKey(bundle.identity)
  )
    return 'Saved panel edits belong to a different body, asset, pair or catalogue.';
  if (JSON.stringify(v).length > 64000) return 'Saved panel edits exceed the local limit.';
  return panelPhotoProblem(v.mapping, metadata, bundle.top.panelLayout);
}
/** One metadata-only slot per owner. Never stores images or body geometry. */
export function panelDraftRepository(io: PanelEditIO) {
  const queues = new Map<string, Promise<unknown>>(),
    revisions = new Map<string, number>(),
    blocked = new Set<string>();
  function queue<T>(owner: string, action: () => Promise<T>) {
    if (ownerProblem(owner)) return Promise.reject(new Error('Invalid local draft owner.'));
    const next = (queues.get(owner) ?? Promise.resolve()).catch(() => {}).then(action);
    queues.set(owner, next);
    return next;
  }
  function remove(owner: string) {
    revisions.set(owner, (revisions.get(owner) ?? 0) + 1);
    return queue(owner, () => io.remove(owner));
  }
  return {
    allow(owner: string) {
      if (ownerProblem(owner)) throw Error('Invalid local draft owner.');
      blocked.delete(owner);
    },
    endOwner(owner: string) {
      blocked.add(owner);
      return remove(owner);
    },
    remove,
    async save(owner: string, bundle: FamilyBundle, metadata: PhotoMetadata, mapping: PanelPhoto) {
      if (blocked.has(owner)) throw Error('This local session has ended.');
      const revision = (revisions.get(owner) ?? 0) + 1;
      revisions.set(owner, revision);
      const value: PanelEditDraft = {
        version: 1,
        kind: 'local_development_panel_edits',
        selection: clone(bundle.identity),
        mapping: clone(mapping),
      };
      const problem = draftProblem(value, bundle, metadata);
      if (problem) throw Error(problem);
      await queue(owner, async () => {
        if (blocked.has(owner) || revisions.get(owner) !== revision)
          throw Error('Panel save was superseded.');
        await io.write(owner, value);
      });
    },
    async load(owner: string, bundle: FamilyBundle, metadata: PhotoMetadata) {
      const revision = revisions.get(owner) ?? 0,
        value = await queue(owner, async () => (blocked.has(owner) ? null : io.read(owner)));
      if (blocked.has(owner) || (revisions.get(owner) ?? 0) !== revision)
        throw Error('Panel load was superseded.');
      if (value === null) return null;
      const problem = draftProblem(value, bundle, metadata);
      if (problem) throw Error(problem);
      return clone((value as PanelEditDraft).mapping);
    },
  };
}
