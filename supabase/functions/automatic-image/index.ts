import { mediaStore } from '../_shared/mediaStore.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, env, json, service } from '../_shared/platform.ts';
import {
  automaticImageConsent,
  automaticImagePolicy,
  automaticImageDisclosure,
  pngBytes,
} from '../../../packages/core/src/automaticImage.ts';
import { requestImageAction } from '../_shared/requestImage.ts';
import { validApproximateModelBinding } from '../../../packages/core/src/approximateModel.ts';
const uuid = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
async function digest(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
}
async function boundedBody(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new Error('Request required');
  let n = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > 12 * 1024 * 1024) {
      await reader.cancel();
      throw new Error('Request too large');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(n);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(all));
}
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
  if (auth || !user || !user.email_confirmed_at || access || !active)
    return json({ error: 'Verified active account required' }, 403);
  const db = service(),
    bucket = mediaStore(db, 'automatic-images', user.id);
  try {
    const body = await boundedBody(req);
    if (['request_context', 'request_cancel'].includes(body.action)) {
      try {
        return json(await requestImageAction(db, user, body, {}, false));
      } catch (error) {
        return json(
          { error: error instanceof Error ? error.message : 'Request picture unavailable' },
          400,
        );
      }
    }
    const { data: cfg, error: configError } = await db
      .from('automatic_image_settings')
      .select('*')
      .eq('id', true)
      .single();
    if (configError || !cfg || cfg.processor !== 'FASHN')
      return json({ error: 'Generation configuration unavailable' }, 503);
    let policy;
    try {
      policy = automaticImagePolicy(cfg.provider_profile, cfg.credit_cap);
    } catch {
      return json({ error: 'Generation configuration unavailable' }, 503);
    }
    const unlimitedTest = cfg.unlimited_test_user_id === user.id;
    const evaluationOpen =
      unlimitedTest ||
      (Date.parse(cfg.evaluation_starts_at) <= Date.now() &&
        Date.parse(cfg.evaluation_expires_at) > Date.now());
    const enabled =
      evaluationOpen &&
      cfg.enabled &&
      Array.isArray(cfg.allowed_users) &&
      cfg.allowed_users.includes(user.id) &&
      Deno.env.get('AUTOMATIC_IMAGE_CREATE_ENABLED') === 'true' &&
      !!Deno.env.get('FASHN_API_KEY');
    if (['request_context', 'request_create', 'request_cancel'].includes(body.action)) {
      try {
        return json(await requestImageAction(db, user, body, cfg, enabled));
      } catch (error) {
        return json(
          { error: error instanceof Error ? error.message : 'Request picture unavailable' },
          400,
        );
      }
    }
    if (body.action === 'settings')
      return json({
        enabled,
        processor: cfg.processor,
        provider_profile: policy.profile,
        credit_cap: policy.creditCap,
        dispatch_enabled: Deno.env.get('AUTOMATIC_IMAGE_DISPATCH_ENABLED') === 'true',
        consent_version: cfg.consent_version,
        disclosure: automaticImageDisclosure,
      });
    if (body.action === 'history') {
      if (typeof body.binding_hash !== 'string' || !/^[a-f0-9]{64}$/.test(body.binding_hash))
        return json({ error: 'Exact avatar binding required' }, 400);
      const { data, error } = await db
        .from('automatic_image_jobs')
        .select(
          'id,status,reference_hash,avatar_hash,binding_hash,provider_profile,credit_cap,code,expires_at',
        )
        .eq('owner_id', user.id)
        .eq('binding_hash', body.binding_hash)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) throw new Error('History unavailable');
      return json({ jobs: data ?? [] });
    }
    if (!uuid(body.id)) return json({ error: 'Valid request identity required' }, 400);
    if (body.action === 'create') {
      const allowed = [
        'action',
        'id',
        'reference',
        'avatar',
        'binding',
        'consent',
        'consent_version',
      ];
      if (Object.keys(body).some((name) => !allowed.includes(name)))
        return json(
          { error: 'Generation model and credit cap are server controlled', code: 'not_reserved' },
          400,
        );
      if (!enabled)
        return json({ error: 'Automatic generation is not activated. No images were sent.' }, 503);
      if (
        body.consent !== true ||
        body.consent_version !== automaticImageConsent ||
        body.consent_version !== cfg.consent_version
      )
        return json({ error: 'Review the current external-processing disclosure' }, 400);
      let reference: Uint8Array, avatar: Uint8Array;
      try {
        reference = pngBytes(body.reference);
        avatar = pngBytes(body.avatar);
      } catch {
        return json(
          { error: 'Choose normalized PNG images up to 4 MB each.', code: 'not_reserved' },
          400,
        );
      }

      if (
        !body.binding ||
        body.binding.version !== 1 ||
        (body.binding.kind !== 'avatar-render-v1' && !validApproximateModelBinding(body.binding)) ||
        typeof body.binding.renderer_hash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(body.binding.renderer_hash) ||
        JSON.stringify(body.binding).length > 12000
      )
        return json({ error: 'Frozen avatar binding required', code: 'not_reserved' }, 400);
      const rh = await digest(reference),
        ah = await digest(avatar),
        bh = await digest(new TextEncoder().encode(JSON.stringify(body.binding)));
      const { data: reserved, error: reserve } = await db.rpc('reserve_automatic_image', {
        jid: body.id,
        uid: user.id,
        rh,
        ah,
        bh,
        b: body.binding,
        consent: body.consent_version,
      });
      const job = Array.isArray(reserved) ? reserved[0] : reserved;
      if (reserve || !job)
        return json(
          {
            error:
              'Generation allowance, pending request or identity conflict. Recover or refresh status before retrying.',
            code: 'not_reserved',
          },
          409,
        );
      if (job.status === 'uploading') {
        // Only exact captured bytes, deterministic immutable paths, no upsert.
        for (const [name, bytes] of [
          ['reference', reference],
          ['avatar', avatar],
        ] as const) {
          const path = `${user.id}/${body.id}/${name}.png`;
          const { error } = await bucket.upload(path, bytes, {
            contentType: 'image/png',
            upsert: false,
          });
          if (error) {
            const { data: old } = await bucket.download(path);
            if (
              !old ||
              (await digest(new Uint8Array(await old.arrayBuffer()))) !== (await digest(bytes))
            )
              throw new Error('Input upload failed');
          }
        }
        const { error } = await db
          .from('automatic_image_jobs')
          .update({ status: 'queued', lease_until: null })
          .eq('id', body.id)
          .eq('owner_id', user.id)
          .eq('status', 'uploading');
        if (error) throw new Error('Input registration failed');
      }
    }
    const { data: job, error } = await db
      .from('automatic_image_jobs')
      .select('*')
      .eq('id', body.id)
      .eq('owner_id', user.id)
      .gt('expires_at', new Date().toISOString())
      .single();
    if (error || !job) return json({ error: 'Preview unavailable' }, 404);
    if (body.action === 'cancel') {
      const { data: cancelled, error: cancelError } = await db
        .from('automatic_image_jobs')
        .update({ status: 'cancelled', token: null })
        .eq('id', body.id)
        .eq('owner_id', user.id)
        .in('status', ['uploading', 'queued', 'submitting', 'waiting', 'polling', 'uncertain'])
        .select('id');
      if (cancelError) throw new Error('Cancellation unavailable');
      return json({
        id: body.id,
        status: cancelled?.length ? 'cancelled' : job.status,
        notice: 'A submitted provider request may still finish and incur its original charge.',
      });
    }
    if (!['create', 'status'].includes(body.action)) return json({ error: 'Unknown action' }, 400);
    let url: string | null = null;
    if (job.status === 'ready' && job.result_path) {
      const { data: signed, error } = await bucket.createSignedUrl(job.result_path, 60);
      if (error) throw new Error('Result unavailable');
      url = signed.signedUrl;
    }
    return json({
      id: job.id,
      status: job.status,
      provider_profile: job.provider_profile,
      credit_cap: job.credit_cap,
      reference_hash: job.reference_hash,
      avatar_hash: job.avatar_hash,
      binding_hash: job.binding_hash,
      code: job.code,
      url,
      expires_at: job.expires_at,
      kind: 'generated-image-2d',
    });
  } catch {
    return json(
      {
        error:
          'Image preview unavailable. Refresh the same request before retrying; no automatic resubmission was made.',
      },
      400,
    );
  }
}
if (import.meta.main) Deno.serve(handler);
