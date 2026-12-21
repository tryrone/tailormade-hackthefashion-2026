import { photoDraftRepository, type DraftIO } from './draftRepository';
import { browserHash } from './browserPhoto';
import { panelEdits } from './panelDraftStorage';
const blocked = new Set<string>();
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tailormade-local-visual-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Private local draft storage is unavailable.'));
  });
}
async function transaction<T>(
  owner: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(owner)) throw new Error('Invalid local draft owner.');
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('drafts', mode),
        request = operation(tx.objectStore('drafts'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(new Error('Local draft could not be stored.'));
    });
  } finally {
    db.close();
  }
}
const io: DraftIO = {
  async write(owner, value) {
    if (blocked.has(owner)) throw new Error('This local session has ended.');
    await transaction(owner, 'readwrite', (store) => {
      if (blocked.has(owner)) throw new Error('This local session has ended.');
      return store.put(value, owner);
    });
  },
  async read(owner) {
    if (blocked.has(owner)) return null;
    return (await transaction(owner, 'readonly', (store) => store.get(owner))) ?? null;
  },
  async remove(owner) {
    await transaction(owner, 'readwrite', (store) => store.delete(owner));
  },
};
export const visualDrafts = photoDraftRepository(io, browserHash);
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
