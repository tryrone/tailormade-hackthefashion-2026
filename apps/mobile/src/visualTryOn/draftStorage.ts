import { Directory, File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { photoDraftRepository, type DraftIO } from './draftRepository';
import { limits } from './photo';
import { panelEdits } from './panelDraftStorage';
const blocked = new Set<string>();
async function sha256(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(bytes))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
function root(owner: string) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(owner)) throw new Error('Invalid local draft owner.');
  return new Directory(Paths.document, 'visual-try-on-v1', owner);
}
const io: DraftIO = {
  async write(owner, value) {
    if (blocked.has(owner)) throw new Error('This local session has ended.');
    const directory = root(owner);
    directory.create({ intermediates: true, idempotent: true });
    const next = directory.createDirectory(`${Date.now()}-${Crypto.randomUUID()}`);
    try {
      new File(next, 'source.bin').write(value.source);
      new File(next, 'normalized.png').write(value.normalized);
      // Commit marker last, in a new generation: interruption cannot truncate the previous draft.
      new File(next, 'manifest.json').write(JSON.stringify(value.manifest));
    } catch (error) {
      next.delete();
      throw error;
    }
    for (const previous of directory.list())
      if (previous instanceof Directory && previous.uri !== next.uri) previous.delete();
  },
  async read(owner) {
    const directory = root(owner);
    if (!directory.exists || blocked.has(owner)) return null;
    const generations = directory
      .list()
      .filter((entry): entry is Directory => entry instanceof Directory)
      .sort((a, b) => b.uri.localeCompare(a.uri));
    for (const candidate of generations) {
      const manifest = new File(candidate, 'manifest.json'),
        source = new File(candidate, 'source.bin'),
        normalized = new File(candidate, 'normalized.png');
      if (!manifest.exists) continue;
      if (
        manifest.size > 64000 ||
        !source.exists ||
        !normalized.exists ||
        source.size > limits.bytes ||
        normalized.size > limits.outputBytes
      )
        throw new Error('Saved draft files are damaged.');
      return {
        manifest: JSON.parse(await manifest.text()),
        source: await source.bytes(),
        normalized: await normalized.bytes(),
      };
    }
    return null;
  },
  async remove(owner) {
    const directory = root(owner);
    if (directory.exists) directory.delete();
  },
};
export const visualDrafts = photoDraftRepository(io, sha256);
export function allowVisualDrafts(owner: string) {
  blocked.delete(owner);
  if (typeof __DEV__ !== 'undefined' && __DEV__) panelEdits.allow(owner);
}
export async function clearVisualDrafts(owner: string) {
  blocked.add(owner);
  if (typeof __DEV__ !== 'undefined' && __DEV__)
    await Promise.all([visualDrafts.remove(owner), panelEdits.endOwner(owner)]);
  else await visualDrafts.remove(owner);
}
