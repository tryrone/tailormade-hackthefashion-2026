import type { PanelEditIO } from './panelDraftRepository';
export interface PanelDirectory {
  uri: string;
  exists: boolean;
  create(options: { intermediates: boolean; idempotent: boolean }): void;
  list(): unknown[];
  createDirectory(name: string): PanelDirectory;
  delete(): void;
}
export interface PanelFile {
  exists: boolean;
  size: number;
  text(): Promise<string>;
  write(value: string): void;
}
export type NativePanelPorts = {
  root: (owner: string) => PanelDirectory;
  isDirectory: (value: unknown) => value is PanelDirectory;
  file: (directory: PanelDirectory, name: string) => PanelFile;
  hash: (text: string) => Promise<string>;
  now: () => number;
  uuid: () => string;
};
/** Shared recovery algorithm. Expo supplies only filesystem/crypto primitives. */
export function nativePanelDraftIO(p: NativePanelPorts): PanelEditIO {
  const root = (owner: string) => {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(owner)) throw Error('Invalid local draft owner.');
    return p.root(owner);
  };
  function stamp(dir: PanelDirectory) {
    const name = dir.uri.split('/').filter(Boolean).at(-1) ?? '',
      match = name.match(/^(\d{1,16})-[a-zA-Z0-9-]{1,80}$/),
      n = match ? Number(match[1]) : NaN;
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  const generations = (dir: PanelDirectory) =>
    dir
      .list()
      .filter(p.isDirectory)
      .filter((d) => stamp(d) !== null)
      .sort((a, b) => stamp(b)! - stamp(a)!);
  return {
    async read(owner) {
      const dir = root(owner);
      if (!dir.exists) return null;
      for (const child of generations(dir)) {
        const marker = p.file(child, 'committed.sha256'),
          payload = p.file(child, 'draft.json');
        if (!marker.exists || marker.size !== 64) continue;
        const expected = await marker.text();
        if (!/^[a-f0-9]{64}$/.test(expected)) continue;
        if (!payload.exists || payload.size > 64000) throw Error('Saved panel edits are damaged.');
        const text = await payload.text();
        if (text.length > 64000 || (await p.hash(text)) !== expected)
          throw Error('Saved panel edits are damaged.');
        try {
          return JSON.parse(text);
        } catch {
          throw Error('Saved panel edits are damaged.');
        }
      }
      return null;
    },
    async write(owner, value) {
      const text = JSON.stringify(value);
      if (text.length > 64000) throw Error('Panel draft too large.');
      const dir = root(owner);
      dir.create({ intermediates: true, idempotent: true });
      const previous = generations(dir),
        time = Math.max(Math.floor(p.now()), (previous.length ? stamp(previous[0])! : 0) + 1),
        nonce = p.uuid();
      if (!Number.isSafeInteger(time) || time < 0 || !/^[a-zA-Z0-9-]{1,80}$/.test(nonce))
        throw Error('Invalid local draft generation.');
      const next = dir.createDirectory(`${time}-${nonce}`);
      try {
        const payload = p.file(next, 'draft.json'),
          marker = p.file(next, 'committed.sha256');
        payload.write(text);
        const checksum = await p.hash(text);
        if (
          !/^[a-f0-9]{64}$/.test(checksum) ||
          payload.size > 64000 ||
          (await payload.text()) !== text
        )
          throw Error('Incomplete panel payload.');
        marker.write(checksum);
        if (marker.size !== 64 || (await marker.text()) !== checksum)
          throw Error('Incomplete panel commit.');
      } catch {
        try {
          next.delete();
        } catch {
          /* An uncommitted generation is ignored by read(). */
        }
        throw Error(
          'Panel edits could not be committed. Any previous saved edits remain unchanged.',
        );
      }
      let failed = false;
      for (const child of previous)
        try {
          child.delete();
        } catch {
          failed = true;
        }
      if (failed)
        throw Error(
          'Panel edits were committed, but previous draft cleanup failed. Delete saved edits before leaving this account.',
        );
    },
    async remove(owner) {
      const dir = root(owner);
      if (dir.exists) dir.delete();
    },
  };
}
