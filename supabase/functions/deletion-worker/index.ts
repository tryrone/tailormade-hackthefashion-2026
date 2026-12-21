import { observedWorker } from '../_shared/workerHealth.ts';
import { mediaStore } from '../_shared/mediaStore.ts';
import { json, service } from '../_shared/platform.ts';
async function runWorker(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'Unauthorized' }, 401);
  const secret = Deno.env.get('WORKER_SECRET');
  if (!secret) return json({ error: 'Worker configuration unavailable' }, 503);
  if (authorization !== `Bearer ${secret}`) return json({ error: 'Unauthorized' }, 401);
  const db = service();
  const { data: jobs, error } = await db.rpc('claim_deletion_jobs');
  if (error) return json({ error: 'Deletion queue unavailable' }, 500);
  let completed = 0;
  for (const job of jobs ?? []) {
    let stage = 'storage';
    try {
      // Fail before any side effects when versioned content or an uncertain PUT remains.
      if (
        Deno.env.get('MEDIA_REGISTRY_ENABLED') === 'true' ||
        Deno.env.get('MEDIA_S3_BUCKET') ||
        Deno.env.get('MEDIA_WRITE_PROVIDER') === 's3'
      ) {
        const { data: inventory, error: inventoryError } = await db.rpc('media_erasure_inventory', {
          uid: job.user_id,
        });
        if (inventoryError || !Array.isArray(inventory))
          throw new Error('Media erasure inventory unavailable');
        for (const item of inventory) {
          if (
            !['order-images', 'automatic-images', 'preview-assets'].includes(item.logical_bucket) ||
            typeof item.logical_path !== 'string'
          )
            throw new Error('Invalid erasure inventory');
          const { error: erase } = await mediaStore(db, item.logical_bucket).remove([
            item.logical_path,
          ]);
          if (erase) throw erase;
        }
        const { error } = await db.rpc('assert_media_erasure_ready', { uid: job.user_id });
        if (error) throw new Error('Version-aware media erasure is not verified');
      }
      // Include ready candidates and abandoned uploads, and re-enumerate on every retry.
      const { data: previewPaths, error: previewError } = await db.rpc(
        'deletion_preview_asset_paths',
        { job_id: job.id },
      );
      if (previewError) throw previewError;
      for (let i = 0; i < (previewPaths ?? []).length; i += 100) {
        const { error } = await mediaStore(db, 'preview-assets').remove(
          previewPaths.slice(i, i + 100),
        );
        if (error) throw error;
      }
      const { data: remaining, error: verifyPreviewError } = await db.rpc(
        'deletion_preview_asset_paths',
        { job_id: job.id },
      );
      if (verifyPreviewError || remaining?.length)
        throw new Error('Preview removal could not be verified');
      const paths: string[] = job.storage_paths;
      if (!job.storage_removed) {
        for (let i = 0; i < paths.length; i += 100) {
          const { error } = await mediaStore(db, 'order-images').remove(paths.slice(i, i + 100));
          if (error) throw error;
        }
        for (const path of paths) {
          const { data, error } = await db.storage.from('order-images').exists(path);
          const storageError = error as {
            status?: number;
            code?: string;
            originalError?: { status?: number };
          } | null;
          const status = Number(storageError?.status ?? storageError?.originalError?.status);
          // Current Storage info uses HTTP 400 with the stable NoSuchKey code for
          // an absent object. Never treat AccessDenied/NoSuchBucket as absence.
          const verifiedMissingError =
            (storageError?.code === 'NoSuchKey' && (status === 400 || status === 404)) ||
            (storageError?.code == null && status === 404);
          if (data !== false || (error && !verifiedMissingError))
            throw new Error('Storage removal could not be verified');
        }
        const { error } = await db
          .from('deletion_jobs')
          .update({ storage_removed: true })
          .eq('id', job.id);
        if (error) throw error;
      }
      const { data: generatedPaths, error: generatedError } = await db.rpc(
        'deletion_automatic_image_paths',
        { uid: job.user_id },
      );
      if (
        generatedError ||
        !Array.isArray(generatedPaths) ||
        generatedPaths.some(
          (path) => typeof path !== 'string' || !path.startsWith(`${job.user_id}/`),
        )
      )
        throw new Error('Generated image inventory unavailable');
      for (let i = 0; i < (generatedPaths ?? []).length; i += 100) {
        const { error } = await mediaStore(db, 'automatic-images').remove(
          generatedPaths.slice(i, i + 100),
        );
        if (error) throw error;
      }
      const verifyGenerated = await db.rpc('deletion_automatic_image_paths', { uid: job.user_id });
      if (
        verifyGenerated.error ||
        !Array.isArray(verifyGenerated.data) ||
        verifyGenerated.data.length
      )
        throw new Error('Generated image removal could not be verified');
      const stylePaths = await db.rpc('deletion_style_reference_paths', { uid: job.user_id });
      if (stylePaths.error || !Array.isArray(stylePaths.data))
        throw new Error('Style reference inventory unavailable');
      for (let i = 0; i < stylePaths.data.length; i += 100) {
        const removed = await db.storage
          .from('style-references')
          .remove(stylePaths.data.slice(i, i + 100));
        if (removed.error) throw removed.error;
      }
      const styleRemaining = await db.rpc('deletion_style_reference_paths', { uid: job.user_id });
      if (styleRemaining.error || !Array.isArray(styleRemaining.data) || styleRemaining.data.length)
        throw new Error('Style reference removal could not be verified');
      stage = 'identity';
      if (!job.identity_removed) {
        // Hard-delete Auth identities/sessions; financial FKs point to a retained anonymized profile key.
        const { error } = await db.auth.admin.deleteUser(job.user_id);
        if (error && error.code !== 'user_not_found') throw error;
        const verify = await db.auth.admin.getUserById(job.user_id);
        if (verify.data.user || !verify.error || verify.error.code !== 'user_not_found')
          throw new Error('Identity removal could not be verified');
        const { error: save } = await db
          .from('deletion_jobs')
          .update({ identity_removed: true })
          .eq('id', job.id);
        if (save) throw save;
      }
      stage = 'database';
      const { error } = await db.rpc('complete_deletion_data', { job_id: job.id });
      if (error) throw error;
      completed++;
    } catch (error) {
      const draining = (error as { code?: string })?.code === 'media_draining';
      console.error('Deletion job failed', job.id, stage);
      await db
        .from('deletion_jobs')
        .update({
          status: !draining && job.attempts >= 5 ? 'failed' : 'pending',
          ...(draining ? { attempts: Math.max(0, job.attempts - 1) } : {}),
          last_error: 'Cleanup failed; inspect service logs and retry after reconciliation.',
        })
        .eq('id', job.id);
    }
  }
  return json({ completed });
}
export async function handler(req: Request) {
  return observedWorker('deletion-worker', req, runWorker);
}
if (import.meta.main) Deno.serve(handler);
