import { eraseMediaVersions } from './mediaErasure.ts';
import { s3Erasure } from './s3Erasure.ts';
import {
  type MediaBucket,
  s3MediaKey,
  validateMediaPath,
  validateMediaPayload,
} from '../../../packages/core/src/mediaStorage.ts';
import { s3Media, s3WritesEnabled } from './s3Media.ts';
import { mediaDigest, validateMediaSignature } from './mediaBytes.ts';
const limits = { 'order-images': 8388608, 'automatic-images': 4194304, 'preview-assets': 10485760 };
const registryEnabled = () =>
  Deno.env.get('MEDIA_REGISTRY_ENABLED') === 'true' ||
  !!Deno.env.get('MEDIA_S3_BUCKET') ||
  Deno.env.get('MEDIA_WRITE_PROVIDER') === 's3';
/** Server-only adapter. Caller must authorize every identity before invoking. */
export function mediaStore(db: any, bucket: MediaBucket, ownerId?: string) {
  const legacy = db.storage.from(bucket);
  async function registered(path: string) {
    if (!registryEnabled()) return null;
    const { data, error } = await db
      .from('media_registry')
      .select('*')
      .eq('logical_bucket', bucket)
      .eq('logical_path', path)
      .maybeSingle();
    if (error) throw new Error('Media registry unavailable');
    return data;
  }
  async function pending(path: string) {
    if (!registryEnabled()) return null;
    const { data, error } = await db
      .from('media_upload_intents')
      .select('*')
      .eq('logical_bucket', bucket)
      .eq('logical_path', path)
      .maybeSingle();
    if (error) throw new Error('Media upload inventory unavailable');
    return data;
  }
  function s3For(row: any) {
    const s3 = s3Media();
    if (row.physical_bucket !== s3.bucket || !row.object_version_id)
      throw new Error('Media configuration mismatch');
    return s3;
  }
  return {
    async upload(
      path: string,
      bytes: Uint8Array,
      options: { contentType: string; upsert?: boolean },
    ) {
      try {
        const row = await registered(path);
        if (!row && !s3WritesEnabled() && (await pending(path)))
          throw new Error('Pending S3 upload requires reconciliation');
        if (row?.provider === 'supabase' || (!row && !s3WritesEnabled()))
          return await legacy.upload(path, bytes, options);
        if (!s3WritesEnabled()) throw new Error('S3 media writes disabled');
        validateMediaPath(bucket, path);
        validateMediaPayload(bucket, options.contentType, bytes.length);
        validateMediaSignature(options.contentType, bytes);
        if (!ownerId || options.upsert) throw new Error('Immutable media owner required');
        const s3 = s3Media();
        const key = s3MediaKey(Deno.env.get('MEDIA_S3_PREFIX') ?? 'tailormade', bucket, path);
        const digest = await mediaDigest(bytes);
        if (
          row &&
          (row.owner_id !== ownerId ||
            row.object_key !== key ||
            row.physical_bucket !== s3.bucket ||
            row.content_type !== options.contentType ||
            Number(row.byte_size) !== bytes.length ||
            row.sha256 !== digest)
        )
          throw new Error('Media identity conflict');
        const { data: lease, error: reservation } = await db.rpc('reserve_media_write', {
          lb: bucket,
          lp: path,
          uid: ownerId,
          bucket_name: s3.bucket,
          key_name: key,
          mime: options.contentType,
          size_bytes: bytes.length,
          digest,
        });
        if (reservation || typeof lease?.write_expires_at !== 'string')
          throw new Error('Media upload reservation unavailable');
        const verified = await s3.putVerified(
          key,
          bytes,
          options.contentType,
          lease.write_expires_at,
        );
        const { error } = await db.rpc('register_verified_media', {
          lb: bucket,
          lp: path,
          uid: ownerId,
          provider_name: 's3',
          bucket_name: s3.bucket,
          key_name: key,
          mime: options.contentType,
          size_bytes: bytes.length,
          digest: verified.sha256,
          version_id: verified.versionId,
        });
        if (error) throw new Error('Media registration unconfirmed; retry same identity');
        return { data: { path }, error: null };
      } catch (error) {
        return { data: null, error };
      }
    },
    async download(path: string) {
      try {
        const row = await registered(path);
        if (!row || row.provider === 'supabase') return await legacy.download(path);
        const stored = await s3For(row).download(
          row.object_key,
          limits[bucket],
          row.object_version_id,
        );
        if (
          stored.bytes.length !== Number(row.byte_size) ||
          (await mediaDigest(stored.bytes)) !== row.sha256
        )
          throw new Error('Media size mismatch');
        return {
          data: new Blob([new Uint8Array(stored.bytes)], { type: row.content_type }),
          error: null,
        };
      } catch (error) {
        return { data: null, error };
      }
    },
    async createSignedUrl(path: string, seconds = 60) {
      try {
        const row = await registered(path);
        if (!row || row.provider === 'supabase') return await legacy.createSignedUrl(path, seconds);
        return {
          data: {
            signedUrl: await s3For(row).signedRead(row.object_key, seconds, row.object_version_id),
          },
          error: null,
        };
      } catch (error) {
        return { data: null, error };
      }
    },
    async remove(paths: string[]) {
      try {
        for (const path of paths) {
          const row = await registered(path),
            intent = await pending(path);
          const target = row?.provider === 's3' ? row : intent;
          if (!target) continue;
          if (
            intent &&
            row?.provider === 's3' &&
            (intent.physical_bucket !== row.physical_bucket || intent.object_key !== row.object_key)
          )
            throw new Error('Conflicting erasure inventory');
          // Database authorization verifies disabled customer/owner or expired job,
          // plus a five-minute quiescence window before version enumeration.
          const { error: quiescent } = await db.rpc('assert_media_erasure_quiescent', {
            lb: bucket,
            lp: path,
          });
          if (quiescent)
            throw Object.assign(new Error('Media upload activity has not quiesced'), {
              code: String(quiescent.message ?? '').includes('draining')
                ? 'media_draining'
                : 'media_blocked',
            });
          await eraseMediaVersions(s3Erasure(target.physical_bucket), target.object_key);
          const { error: finalized } = await db.rpc('finalize_media_erasure', {
            lb: bucket,
            lp: path,
            bucket_name: target.physical_bucket,
            key_name: target.object_key,
          });
          if (finalized) throw new Error('Media erasure registration unconfirmed');
        }
        // A migrated logical identity may still have its retained legacy original.
        // Remove that separately; its storage inventory continues to gate completion.
        return await legacy.remove(paths);
      } catch (error) {
        return { data: null, error };
      }
    },
  };
}
