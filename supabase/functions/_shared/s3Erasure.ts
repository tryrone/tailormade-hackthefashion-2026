import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { XMLParser, XMLValidator } from 'npm:fast-xml-parser@5.3.3';
import { env } from './platform.ts';
import { boundedBytes } from './mediaBytes.ts';
import { type ErasurePorts, type VersionPage } from './mediaErasure.ts';
export function parseVersionPage(xml: string): VersionPage {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true)
    throw new Error('Invalid version inventory XML');
  const root = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    isArray: (name: string) => name === 'Version' || name === 'DeleteMarker',
  }).parse(xml)?.ListVersionsResult;
  if (!root || !['true', 'false'].includes(root.IsTruncated))
    throw new Error('Invalid version inventory');
  const versions = [];
  for (const [name, deleteMarker] of [
    ['Version', false],
    ['DeleteMarker', true],
  ] as const) {
    const rows = root[name] ?? [];
    if (!Array.isArray(rows)) throw new Error('Invalid version inventory');
    for (const row of rows) {
      if (typeof row.Key !== 'string' || typeof row.VersionId !== 'string' || !row.VersionId)
        throw new Error('Invalid version identity');
      versions.push({ key: row.Key, versionId: row.VersionId, deleteMarker });
    }
  }
  return {
    versions,
    ...(root.IsTruncated === 'true'
      ? { next: { key: root.NextKeyMarker, version: root.NextVersionIdMarker } }
      : {}),
  };
}
/** Separate role and explicit gate: normal upload/read credentials cannot erase versions. */
export function s3Erasure(bucket: string): ErasurePorts {
  if (Deno.env.get('MEDIA_S3_ERASURE_ENABLED') !== 'true')
    throw new Error('S3 permanent erasure is not activated');
  if (bucket !== env('MEDIA_S3_BUCKET') || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket))
    throw new Error('Media bucket mismatch');
  const region = env('MEDIA_S3_REGION');
  if (!/^[a-z]{2}-[a-z]+-\d$/.test(region)) throw new Error('Invalid media region');
  const client = new AwsClient({
    accessKeyId: env('MEDIA_ERASURE_AWS_ACCESS_KEY_ID'),
    secretAccessKey: env('MEDIA_ERASURE_AWS_SECRET_ACCESS_KEY'),
    sessionToken: Deno.env.get('MEDIA_ERASURE_AWS_SESSION_TOKEN'),
    region,
    service: 's3',
    retries: 0,
  });
  const request = (url: URL, init: RequestInit = {}) =>
    client.fetch(url.toString(), {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
  function target(key?: string) {
    if (
      key &&
      (!key.startsWith(`${env('MEDIA_S3_PREFIX')}/`) ||
        key.split('/').some((p) => !p || p === '.' || p === '..'))
    )
      throw new Error('Invalid erasure key');
    return new URL(
      `https://${bucket}.s3.${region}.amazonaws.com/${key ? key.split('/').map(encodeURIComponent).join('/') : ''}`,
    );
  }
  return {
    async list(key, cursor) {
      target(key);
      const url = target();
      url.searchParams.set('versions', '');
      url.searchParams.set('prefix', key);
      url.searchParams.set('max-keys', '1000');
      if (cursor) {
        url.searchParams.set('key-marker', cursor.key);
        url.searchParams.set('version-id-marker', cursor.version);
      }
      const response = await request(url);
      if (!response.ok) throw new Error('S3 version inventory unavailable');
      return parseVersionPage(
        new TextDecoder().decode(await boundedBytes(response, 2 * 1024 * 1024)),
      );
    },
    async removeVersion(key, versionId) {
      const url = target(key);
      url.searchParams.set('versionId', versionId);
      const response = await request(url, { method: 'DELETE' });
      if (!response.ok) throw new Error('S3 version erasure unconfirmed');
    },
  };
}
