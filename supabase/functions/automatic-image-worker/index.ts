import { cleanupExpiredImages } from '../_shared/automaticImageRetention.ts';
import { observedWorker } from '../_shared/workerHealth.ts';
import { mediaStore } from '../_shared/mediaStore.ts';
import { json, service } from '../_shared/platform.ts';
import {
  imageWorkerTick,
  type ImageJob,
  type ImageRepository,
} from '../../../packages/core/src/automaticImage.ts';
import { fashnImage } from '../_shared/fashnImage.ts';
async function hash(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
async function runWorker(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const secret = Deno.env.get('WORKER_SECRET');
  if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`)
    return json({ error: 'Unauthorized' }, 401);
  const db = service(),
    bucket = mediaStore(db, 'automatic-images');
  // Deterministic private paths permit bounded cleanup without listing anyone else's files.
  const { data: expired, error: retentionError } = await db
    .from('automatic_image_jobs')
    .select('id,owner_id')
    .lt('expires_at', new Date().toISOString())
    .order('expires_at', { ascending: true })
    .limit(20);
  if (retentionError || !Array.isArray(expired))
    return json({ error: 'Image retention inventory unavailable' }, 503);
  const retention = await cleanupExpiredImages(
    expired,
    (paths) => bucket.remove(paths),
    async (id) =>
      await db
        .from('automatic_image_jobs')
        .delete()
        .eq('id', id)
        .lt('expires_at', new Date().toISOString()),
  );
  const key = Deno.env.get('FASHN_API_KEY');
  if (Deno.env.get('AUTOMATIC_IMAGE_DISPATCH_ENABLED') !== 'true' || !key)
    return json({ processed: 0, blocked: 'dispatch_not_approved', retention }, 503);
  const repo: ImageRepository = {
    async claim() {
      const { data, error } = await db.rpc('claim_automatic_image');
      if (error) throw new Error('Queue unavailable');
      return data?.[0] ?? null;
    },
    async inputs(job) {
      const { data: profile } = await db
        .from('profiles')
        .select('disabled_at')
        .eq('id', job.owner_id)
        .single();
      const {
        data: { user },
      } = await db.auth.admin.getUserById(job.owner_id);
      if (!profile || profile.disabled_at || !user?.email_confirmed_at)
        throw new Error('Account unavailable');
      const values: Uint8Array[] = [];
      for (const [name, expected] of [
        ['reference', job.reference_hash],
        ['avatar', job.avatar_hash],
      ]) {
        const { data, error } = await bucket.download(`${job.owner_id}/${job.id}/${name}.png`);
        if (error || !data || data.size > 4194304) throw new Error('Input unavailable');
        const bytes = new Uint8Array(await data.arrayBuffer());
        if ((await hash(bytes)) !== expected) throw new Error('Input changed');
        values.push(bytes);
      }
      return { reference: values[0], avatar: values[1] };
    },
    async transition(job, patch) {
      const { data, error } = await db
        .from('automatic_image_jobs')
        .update({ ...patch, token: null, lease_until: null })
        .eq('id', job.id)
        .eq('token', job.token)
        .eq('status', job.status)
        .gt('lease_until', new Date().toISOString())
        .gt('expires_at', new Date().toISOString())
        .select('id');
      if (error) throw new Error('Completion unavailable');
      return !!data?.length;
    },
    async store(job: ImageJob, png) {
      const path = `${job.owner_id}/${job.id}/result.png`;
      const { error } = await mediaStore(db, 'automatic-images', job.owner_id).upload(path, png, {
        contentType: 'image/png',
        upsert: false,
      });
      if (error) {
        // An upload response can be lost after storage committed. Reconcile the
        // exact bytes, never overwrite a different output or create a new charge.
        const { data: existing } = await bucket.download(path);
        if (
          !existing ||
          existing.size !== png.length ||
          (await hash(new Uint8Array(await existing.arrayBuffer()))) !== (await hash(png))
        )
          throw new Error('Result storage unavailable');
      }
      return path;
    },
    async remove(path) {
      const { error } = await bucket.remove([path]);
      if (error) throw new Error('Result erasure is not verified');
    },
  };
  try {
    const result = await imageWorkerTick(repo, (job) =>
      fashnImage(key, fetch, job.provider_profile),
    );
    return json({ ...result, retention }, retention.blocked ? 503 : 200);
  } catch {
    return json({ error: 'Generation worker unavailable', retention }, 503);
  }
}
export async function handler(req: Request) {
  return observedWorker('automatic-image-worker', req, runWorker);
}
if (import.meta.main) Deno.serve(handler);
