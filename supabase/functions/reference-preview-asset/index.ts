import { mediaStore } from '../_shared/mediaStore.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, env, json, service } from '../_shared/platform.ts';
import { inspectGarmentAsset } from '../../../packages/core/src/garmentAsset.ts';
export async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'Unauthorized' }, 401);
  const scoped = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: admin, error: authError } = await scoped.rpc('is_admin');
  if (authError || !admin) return json({ error: 'Administrator MFA required' }, 403);
  const { data: active, error: activeError } = await scoped.rpc('active_account');
  if (activeError || !active) return json({ error: 'Active administrator account required' }, 403);
  try {
    const { job_id, path, revision, manifest } = await req.json();
    if (
      typeof job_id !== 'string' ||
      typeof path !== 'string' ||
      path.length > 200 ||
      !Number.isInteger(revision)
    )
      return json({ error: 'Invalid garment submission' }, 400);
    const db = service();
    const { data: job, error } = await db
      .from('reference_preview_jobs')
      .select('*')
      .eq('id', job_id)
      .eq('status', 'review')
      .eq('revision', revision)
      .single();
    if (error || !job) return json({ error: 'Preview changed. Refresh before uploading.' }, 409);
    if (!new RegExp(`^${job.order_id}/${job.id}/[a-f0-9-]{36}\\.glb$`, 'i').test(path))
      return json({ error: 'Invalid garment path' }, 400);
    const { data: file, error: download } = await mediaStore(db, 'preview-assets').download(path);
    if (download || !file) throw new Error('Garment upload unavailable.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    inspectGarmentAsset(bytes, manifest, job.snapshot);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('');
    const { error: save } = await db.rpc('register_reference_asset', {
      job_id,
      path,
      hash,
      manifest,
      expected_revision: revision,
    });
    if (save)
      return json(
        { error: 'Preview changed or asset registration failed. Refresh before retrying.' },
        409,
      );
    return json({ hash });
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : 'Garment validation failed' },
      400,
    );
  }
}
if (import.meta.main) Deno.serve(handler);
