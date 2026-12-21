/** Server-to-server local garment bridge. No AWS credentials leave this function. */
import { service } from '../_shared/platform.ts';
import { serviceAuthorized } from '../_shared/serviceAuth.ts';
import { boundedBytes } from '../_shared/mediaBytes.ts';
import { mediaStore } from '../_shared/mediaStore.ts';
import {
  validateMediaPath,
  validateMediaPayload,
} from '../../../packages/core/src/mediaStorage.ts';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
export async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!(await serviceAuthorized(req))) return json({ error: 'Unauthorized' }, 401);
  try {
    const body = JSON.parse(new TextDecoder().decode(await boundedBytes(req, 15 * 1024 * 1024)));
    if (typeof body.job_id !== 'string' || typeof body.token !== 'string')
      return json({ error: 'Lease required' }, 403);
    const db = service();
    const { data: input, error: lease } = await db.rpc('local_garment_heartbeat', {
      job_id: body.job_id,
      token: body.token,
    });
    if (lease || !input?.reference_path) return json({ error: 'Lease unavailable' }, 403);
    const { data: job, error } = await db
      .from('reference_preview_jobs')
      .select('id,order_id,customer_id')
      .eq('id', body.job_id)
      .single();
    if (error || !job) return json({ error: 'Job unavailable' }, 403);
    if (body.action === 'reference') {
      const { data, error } = await mediaStore(db, 'order-images').createSignedUrl(
        input.reference_path,
        60,
      );
      if (error || !data) return json({ error: 'Reference unavailable' }, 503);
      return json({ signed_url: data.signedUrl });
    }
    if (
      body.action !== 'upload' ||
      typeof body.path !== 'string' ||
      !body.path.startsWith(`${job.order_id}/${job.id}/`)
    )
      return json({ error: 'Invalid candidate' }, 400);
    validateMediaPath('preview-assets', body.path);
    if (
      typeof body.base64 !== 'string' ||
      body.base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(body.base64)
    )
      return json({ error: 'Invalid bytes' }, 400);
    const bytes = Uint8Array.from(atob(body.base64), (c) => c.charCodeAt(0));
    validateMediaPayload('preview-assets', 'model/gltf-binary', bytes.length);
    const result = await mediaStore(db, 'preview-assets', job.customer_id).upload(
      body.path,
      bytes,
      { contentType: 'model/gltf-binary', upsert: false },
    );
    if (result.error) return json({ error: 'Candidate upload unconfirmed; retain identity' }, 503);
    return json({ path: body.path });
  } catch {
    return json({ error: 'Media operation unavailable' }, 400);
  }
}
if (import.meta.main) Deno.serve(handler);
