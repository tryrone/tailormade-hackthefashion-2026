// Server-only. Never import into client bundles or persist presigned URLs.
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { env } from './platform.ts';
import { boundedBytes, mediaDigest } from './mediaBytes.ts';
export const s3WritesEnabled = () =>
  Deno.env.get('MEDIA_WRITE_PROVIDER') === 's3' &&
  Deno.env.get('MEDIA_S3_ROLLOUT_READY') === 'true';
export function s3Media(writeScope: 'runtime' | 'maintenance' = 'runtime') {
  if (writeScope !== 'runtime' && writeScope !== 'maintenance')
    throw new Error('Invalid S3 write scope');
  const writesEnabled = () =>
    writeScope === 'maintenance'
      ? Deno.env.get('MEDIA_MAINTENANCE_READY') === 'true' &&
        Deno.env.get('MEDIA_MAINTENANCE_EXECUTION_APPROVED') === 'true' &&
        Deno.env.get('MEDIA_MAINTENANCE_S3_WRITE_READY') === 'true'
      : s3WritesEnabled();
  const bucket = env('MEDIA_S3_BUCKET');
  const region = env('MEDIA_S3_REGION');
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !/^[a-z]{2}-[a-z]+-\d$/.test(region))
    throw new Error('Invalid S3 media configuration');
  // Disable library retries: uncertain PUTs must be reconciled, never blindly repeated.
  const client = new AwsClient({
    accessKeyId: env('MEDIA_AWS_ACCESS_KEY_ID'),
    secretAccessKey: env('MEDIA_AWS_SECRET_ACCESS_KEY'),
    sessionToken: Deno.env.get('MEDIA_AWS_SESSION_TOKEN'),
    region,
    service: 's3',
    retries: 0,
  });
  function url(key: string, version?: string) {
    if (
      !key ||
      key.length > 1024 ||
      key.startsWith('/') ||
      key.split('/').some((p) => !p || p === '.' || p === '..')
    )
      throw new Error('Invalid S3 object key');
    const target = new URL(
      `https://${bucket}.s3.${region}.amazonaws.com/${key.split('/').map(encodeURIComponent).join('/')}`,
    );
    if (version) target.searchParams.set('versionId', version);
    return target;
  }
  const request = (target: URL, init: RequestInit = {}) =>
    client.fetch(target.toString(), {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
  async function download(key: string, limit: number, version?: string) {
    const response = await request(url(key, version));
    if (!response.ok) throw new Error('S3 media unavailable');
    const versionId = response.headers.get('x-amz-version-id');
    if (!versionId || versionId === 'null' || (version && versionId !== version))
      throw new Error('Versioned media required');
    return {
      bytes: await boundedBytes(response, limit),
      versionId,
      contentType: response.headers.get('content-type')?.split(';')[0],
    };
  }
  return {
    bucket,
    download,
    async putVerified(key: string, bytes: Uint8Array, contentType: string, writeExpiresAt: string) {
      if (!writesEnabled()) throw new Error('S3 media writes disabled');
      const deadline = Date.parse(writeExpiresAt);
      if (!Number.isFinite(deadline) || deadline <= Date.now() || deadline > Date.now() + 60000)
        throw new Error('Media write reservation expired');
      const target = url(key);
      target.searchParams.set('X-Amz-Expires', '30');
      // The signature is anchored to the durable reservation, not a delayed process wake.
      const datetime = new Date(deadline - 30000).toISOString().replace(/[:-]|\.\d{3}/g, '');
      let version: string | undefined;
      try {
        const signed = await client.sign(target.toString(), {
          method: 'PUT',
          body: new Uint8Array(bytes),
          headers: {
            'Content-Type': contentType,
            'If-None-Match': '*',
            'x-amz-server-side-encryption': 'AES256',
          },
          redirect: 'error',
          signal: AbortSignal.timeout(30000),
          aws: { signQuery: true, datetime, allHeaders: true },
        });
        if (deadline <= Date.now()) throw new Error('Media write reservation expired');
        const response = await fetch(signed);
        if (!response.ok && response.status !== 412) throw new Error('S3 media upload unconfirmed');
        version = response.headers.get('x-amz-version-id') ?? undefined;
      } catch {
        // PUT may have committed. Reconcile exact bytes before caller can retry same identity.
      }
      const stored = await download(key, bytes.length, version);
      if (
        stored.contentType !== contentType ||
        stored.bytes.length !== bytes.length ||
        stored.bytes.some((v, i) => v !== bytes[i])
      )
        throw new Error('S3 media checksum mismatch');
      return { sha256: await mediaDigest(bytes), versionId: stored.versionId };
    },
    async signedRead(key: string, seconds = 60, version?: string) {
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 300)
        throw new Error('Invalid media link lifetime');
      if (!version || version === 'null') throw new Error('Versioned media required');
      const target = url(key, version);
      target.searchParams.set('X-Amz-Expires', String(seconds));
      target.searchParams.set('response-cache-control', 'private, no-store');
      return (await client.sign(target.toString(), { method: 'GET', aws: { signQuery: true } }))
        .url;
    },
  };
}
