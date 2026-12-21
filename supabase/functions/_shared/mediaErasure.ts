/** Pure version-erasure protocol. Every version and delete marker must be absent. */
export type MediaVersion = { key: string; versionId: string; deleteMarker: boolean };
export type VersionPage = { versions: MediaVersion[]; next?: { key: string; version: string } };
export interface ErasurePorts {
  list(key: string, cursor?: { key: string; version: string }): Promise<VersionPage>;
  removeVersion(key: string, versionId: string): Promise<void>;
}
export async function enumerateMediaVersions(
  ports: ErasurePorts,
  key: string,
): Promise<MediaVersion[]> {
  const versions: MediaVersion[] = [];
  const seen = new Set<string>();
  const cursors = new Set<string>();
  let cursor: { key: string; version: string } | undefined;
  for (let page = 0; page < 100; page++) {
    const result = await ports.list(key, cursor);
    if (!Array.isArray(result.versions)) throw new Error('Invalid version inventory');
    for (const version of result.versions) {
      if (
        typeof version.key !== 'string' ||
        typeof version.versionId !== 'string' ||
        !version.versionId ||
        typeof version.deleteMarker !== 'boolean'
      )
        throw new Error('Invalid version inventory');
      // Prefix listings may include sibling keys. They must NEVER be deleted.
      if (version.key !== key) continue;
      const id = version.versionId;
      if (seen.has(id)) throw new Error('Duplicate version inventory');
      seen.add(id);
      versions.push(version);
      if (versions.length > 10000) throw new Error('Version inventory exceeds bounded operation');
    }
    if (!result.next) return versions;
    if (
      typeof result.next.key !== 'string' ||
      typeof result.next.version !== 'string' ||
      !result.next.key ||
      !result.next.version
    )
      throw new Error('Invalid version pagination');
    const token = JSON.stringify(result.next);
    if (cursors.has(token)) throw new Error('Version inventory did not advance');
    cursors.add(token);
    cursor = result.next;
  }
  throw new Error('Version pagination exceeds bounded operation');
}
export async function eraseMediaVersions(ports: ErasurePorts, key: string): Promise<void> {
  const versions = await enumerateMediaVersions(ports, key);
  for (const version of versions) await ports.removeVersion(key, version.versionId);
  // A DELETE 204 or current-object HEAD 404 alone never proves erasure.
  if ((await enumerateMediaVersions(ports, key)).length)
    throw new Error('Media version erasure unconfirmed');
}
