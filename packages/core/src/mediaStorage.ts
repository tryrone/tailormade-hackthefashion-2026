/** Server-owned immutable media identity. Never persist a signed URL here. */
export const mediaBuckets = ['order-images', 'automatic-images', 'preview-assets'] as const;
export type MediaBucket = (typeof mediaBuckets)[number];
export type MediaLocation = {
  provider: 'supabase' | 's3';
  bucket: string;
  key: string;
};
export type VerifiedMedia = MediaLocation & {
  logicalBucket: MediaBucket;
  logicalPath: string;
  ownerId: string;
  bytes: number;
  contentType: string;
  sha256: string;
};
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const paths: Record<MediaBucket, RegExp> = {
  'order-images': new RegExp(`^${uuid}/${uuid}\\.(jpg|png|webp)$`, 'i'),
  'automatic-images': new RegExp(`^${uuid}/${uuid}/(reference|avatar|result)\\.png$`, 'i'),
  'preview-assets': new RegExp(`^${uuid}/${uuid}/${uuid}\\.glb$`, 'i'),
};
export function validateMediaPath(bucket: MediaBucket, path: string): void {
  if (!paths[bucket]?.test(path)) throw new Error('Invalid media identity');
}
/** Namespaces existing keys without mixing projects in a shared physical bucket. */
export function s3MediaKey(prefix: string, bucket: MediaBucket, path: string): string {
  validateMediaPath(bucket, path);
  if (!/^[a-z0-9][a-z0-9/_-]*$/.test(prefix) || prefix.endsWith('/') || prefix.includes('//'))
    throw new Error('Invalid media prefix');
  return `${prefix}/${bucket}/${path}`;
}
/** A missing registry entry means legacy Supabase, never guessed S3. */
export function resolveMediaLocation(
  bucket: MediaBucket,
  path: string,
  registered: VerifiedMedia | null,
): MediaLocation {
  validateMediaPath(bucket, path);
  if (!registered) return { provider: 'supabase', bucket, key: path };
  if (registered.logicalBucket !== bucket || registered.logicalPath !== path)
    throw new Error('Media registry identity mismatch');
  return { provider: registered.provider, bucket: registered.bucket, key: registered.key };
}
export function validateMediaPayload(
  bucket: MediaBucket,
  contentType: string,
  bytes: number,
): void {
  const limits = {
    'order-images': 8388608,
    'automatic-images': 4194304,
    'preview-assets': 10485760,
  };
  const types = {
    'order-images': ['image/jpeg', 'image/png', 'image/webp'],
    'automatic-images': ['image/png'],
    'preview-assets': ['model/gltf-binary', 'application/octet-stream'],
  };
  if (
    !Number.isSafeInteger(bytes) ||
    bytes < 1 ||
    bytes > limits[bucket] ||
    !types[bucket]?.includes(contentType)
  )
    throw new Error('Invalid media payload');
}
