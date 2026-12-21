import { panelDraftRepository } from './panelDraftRepository';
async function transaction(
  owner: string,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest,
) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(owner)) throw Error('Invalid local draft owner.');
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('tailormade-development-panel-edits-v1', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('edits');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(Error('Private panel storage unavailable.'));
  });
  try {
    return await new Promise<any>((resolve, reject) => {
      const tx = db.transaction('edits', mode),
        r = action(tx.objectStore('edits'));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = tx.onabort = () => reject(Error('Panel storage operation failed.'));
    });
  } finally {
    db.close();
  }
}
export const panelEdits = panelDraftRepository({
  async read(owner) {
    const text = await transaction(owner, 'readonly', (s) => s.get(owner));
    if (text === undefined) return null;
    if (typeof text !== 'string' || text.length > 64000)
      throw Error('Saved panel edits are damaged.');
    return JSON.parse(text);
  },
  async write(owner, value) {
    const text = JSON.stringify(value);
    if (text.length > 64000) throw Error('Panel draft too large.');
    await transaction(owner, 'readwrite', (s) => s.put(text, owner));
  },
  async remove(owner) {
    await transaction(owner, 'readwrite', (s) => s.delete(owner));
  },
});
