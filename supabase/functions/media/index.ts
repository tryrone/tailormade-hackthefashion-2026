import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, env, service } from '../_shared/platform.ts';
import { boundedBytes, mediaDigest } from '../_shared/mediaBytes.ts';
import { mediaStore } from '../_shared/mediaStore.ts';
import { s3WritesEnabled } from '../_shared/s3Media.ts';
import {
  mediaBuckets,
  type MediaBucket,
  validateMediaPath,
  validateMediaPayload,
} from '../../../packages/core/src/mediaStorage.ts';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store',
      Pragma: 'no-cache',
    },
  });
export async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'Sign in required' }, 401);
  const scoped = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const {
    data: { user },
    error: auth,
  } = await scoped.auth.getUser();
  const { data: active, error: access } = await scoped.rpc('active_account');
  if (auth || !user?.email_confirmed_at || access || !active)
    return json({ error: 'Verified active account required' }, 403);
  try {
    const body = JSON.parse(new TextDecoder().decode(await boundedBytes(req, 15 * 1024 * 1024)));
    if (body.action === 'capabilities')
      return json({ write_provider: s3WritesEnabled() ? 's3' : 'supabase' });
    const bucket = body.bucket as MediaBucket,
      path = body.path;
    if (!mediaBuckets.includes(bucket) || typeof path !== 'string')
      return json({ error: 'Invalid media identity' }, 400);
    validateMediaPath(bucket, path);
    if (body.action === 'read') {
      const { data: allowed, error } = await scoped.rpc('media_read_allowed', {
        lb: bucket,
        lp: path,
      });
      if (error || !allowed) return json({ error: 'Media access denied' }, 403);
      const signed = await mediaStore(service(), bucket).createSignedUrl(path, 60);
      if (signed.error || !signed.data) return json({ error: 'Media unavailable' }, 503);
      return json({ signed_url: signed.data.signedUrl, expires_in: 60 });
    }
    if (body.action !== 'upload' || bucket === 'automatic-images')
      return json({ error: 'Invalid media action' }, 400);
    if (!s3WritesEnabled()) return json({ error: 'S3 uploads are not activated' }, 503);
    const { data: owner, error } = await scoped.rpc('media_upload_owner', { lb: bucket, lp: path });
    if (error || typeof owner !== 'string') return json({ error: 'Media upload denied' }, 403);
    if (
      typeof body.base64 !== 'string' ||
      !body.base64.length ||
      body.base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(body.base64)
    )
      return json({ error: 'Invalid media bytes' }, 400);
    const raw = atob(body.base64),
      bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    validateMediaPayload(bucket, body.content_type, bytes.length);
    const result = await mediaStore(service(), bucket, owner).upload(path, bytes, {
      contentType: body.content_type,
      upsert: false,
    });
    if (result.error)
      return json({ error: 'Upload unconfirmed. Retry the same path and bytes.' }, 503);
    return json({ path, provider: 's3', sha256: await mediaDigest(bytes) });
  } catch {
    return json({ error: 'Invalid or unavailable media' }, 400);
  }
}
if (import.meta.main) Deno.serve(handler);
