import {
  bytesData,
  limits,
  validEdits,
  validMetadata,
  type PreparedPhoto,
  type PhotoEdits,
} from './photo';
import { validPlacement, type PhotoPlacement } from './model';
import template from './template.generated.json';
import { engineeringAvatar, validAvatar, avatarKey, type VisualAvatar } from './body';
export type SavedDraft = {
  version: 2;
  kind: 'local_template_photo';
  template: string;
  templateHash: string;
  body: string;
  avatar: VisualAvatar;
  metadata: PreparedPhoto['metadata'];
  edits: PhotoEdits;
  placement: PhotoPlacement;
};
export type DraftIO = {
  read: (
    owner: string,
  ) => Promise<{ manifest: unknown; source: Uint8Array; normalized: Uint8Array } | null>;
  write: (
    owner: string,
    value: { manifest: SavedDraft; source: Uint8Array; normalized: Uint8Array },
  ) => Promise<void>;
  remove: (owner: string) => Promise<void>;
};
export function validDraft(value: unknown): value is SavedDraft {
  const d = value as SavedDraft;
  return Boolean(
    d &&
    d.version === 2 &&
    d.kind === 'local_template_photo' &&
    d.template === template.id &&
    d.templateHash === template.sha256 &&
    validAvatar(d.avatar) &&
    d.body === avatarKey(d.avatar) &&
    validMetadata(d.metadata) &&
    validEdits(d.edits) &&
    validPlacement(d.placement),
  );
}
export function photoDraftRepository(io: DraftIO, hash: (bytes: Uint8Array) => Promise<string>) {
  const revisions = new Map<string, number>(),
    queues = new Map<string, Promise<unknown>>();
  function enqueue<T>(owner: string, action: () => Promise<T>): Promise<T> {
    const next = (queues.get(owner) ?? Promise.resolve()).catch(() => {}).then(action);
    queues.set(owner, next);
    return next;
  }
  return {
    async save(
      owner: string,
      photo: PreparedPhoto,
      edits: PhotoEdits,
      placement: PhotoPlacement,
      avatar: VisualAvatar = engineeringAvatar,
    ) {
      const revision = (revisions.get(owner) ?? 0) + 1;
      revisions.set(owner, revision);
      const manifest: SavedDraft = {
        version: 2,
        kind: 'local_template_photo',
        template: template.id,
        templateHash: template.sha256,
        body: avatarKey(avatar),
        avatar,
        metadata: photo.metadata,
        edits,
        placement,
      };
      if (
        !validDraft(manifest) ||
        photo.source.length !== photo.metadata.sourceBytes ||
        photo.normalized.length > limits.outputBytes ||
        (await hash(photo.source)) !== photo.metadata.sourceHash ||
        (await hash(photo.normalized)) !== photo.metadata.normalizedHash
      )
        throw new Error('Photo draft failed validation.');
      await enqueue(owner, async () => {
        if (revisions.get(owner) !== revision) throw new Error('Draft save was superseded.');
        await io.write(owner, { manifest, source: photo.source, normalized: photo.normalized });
      });
    },
    async load(owner: string, expectedAvatar: VisualAvatar = engineeringAvatar) {
      const value = await enqueue(owner, () => io.read(owner));
      if (!value) return null;
      // Upgrade only the known v1 engineering fixture. Never infer a customer's body.
      const legacy = value.manifest as any;
      if (legacy?.version === 1 && legacy.body === template.body)
        value.manifest = {
          ...legacy,
          version: 2,
          body: avatarKey(engineeringAvatar),
          avatar: engineeringAvatar,
        };
      if (
        !validDraft(value.manifest) ||
        value.source.length > limits.bytes ||
        value.normalized.length > limits.outputBytes ||
        value.source.length !== value.manifest.metadata.sourceBytes ||
        (await hash(value.source)) !== value.manifest.metadata.sourceHash ||
        (await hash(value.normalized)) !== value.manifest.metadata.normalizedHash
      )
        throw new Error(
          'Saved photo is incompatible or damaged. Delete it and choose the source again.',
        );
      if (
        !validAvatar(expectedAvatar) ||
        avatarKey(value.manifest.avatar) !== avatarKey(expectedAvatar)
      )
        throw new Error(
          'Saved styling belongs to a different body snapshot. The current avatar will not be replaced.',
        );
      return {
        photo: {
          source: value.source,
          normalized: value.normalized,
          data: bytesData(value.normalized),
          metadata: value.manifest.metadata,
        },
        edits: value.manifest.edits,
        placement: value.manifest.placement,
        avatar: value.manifest.avatar,
      };
    },
    async remove(owner: string) {
      revisions.set(owner, (revisions.get(owner) ?? 0) + 1);
      await enqueue(owner, () => io.remove(owner));
    },
  };
}
