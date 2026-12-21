import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, env, json, service } from '../_shared/platform.ts';
import { serviceAuthorized } from '../_shared/serviceAuth.ts';
import { boundedBytes, mediaDigest } from '../_shared/mediaBytes.ts';
import {
  clothsyApi,
  clothsyPublicFailure,
  clothsyResultUrl,
  clothsySelectedAccountAllowed,
  clothsyUuid,
  parseClothsyInput,
} from '../_shared/clothsySelected.ts';
const message = (code: string, status = 200) => json({ status: 'error', code }, status);
const publicErrorCodes = new Set([
  'model_rejected',
  'garment_rejected',
  'image_rejected',
  'expired',
  'provider_quota',
  'provider_busy',
  'provider_unavailable',
  'generation_failed',
]);
type Attempt = {
  id: string;
  provider_id: string | null;
  status: string;
  failure_code: string | null;
  created?: boolean;
};

export async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('', { headers: cors });
  if (req.method !== 'POST') return message('method', 405);
  if (Deno.env.get('CLOTHSY_SELECTED_ENABLED') !== 'true') return message('disabled', 404);
  const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return message('sign_in', 401);
  try {
    const tester = env('CLOTHSY_SELECTED_TEST_USER_ID');
    const serverTest =
      Deno.env.get('CLOTHSY_SELECTED_SERVER_TEST') === 'true' && (await serviceAuthorized(req));
    let owner = tester;
    if (!serverTest) {
      const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.auth.getUser(token);
      if (error || !data.user) return message('sign_in', 401);
      owner = data.user.id;
      if (
        !clothsySelectedAccountAllowed(
          owner,
          tester,
          Deno.env.get('CLOTHSY_SELECTED_JUDGE_USER_ID'),
          Deno.env.get('CLOTHSY_SELECTED_JUDGE_UNTIL'),
        )
      )
        return message('not_enabled_for_account', 403);
    }
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(await boundedBytes(req, 4_100_000)));
    } catch {
      return message('image_limit', 400);
    }
    if (!payload || typeof payload !== 'object') return message('invalid_request', 400);
    if (payload.action === 'judge_access') {
      return !serverTest &&
        owner !== tester &&
        owner === Deno.env.get('CLOTHSY_SELECTED_JUDGE_USER_ID')
        ? json({ status: 'judge_access' })
        : message('not_enabled_for_account', 403);
    }

    const db = service();
    const auth = { Authorization: 'Bearer ' + env('CLOTHSY_API_KEY') };
    const provider = (path: string, init: RequestInit = {}) =>
      fetch(clothsyApi + '/api/v1' + path, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
    const reply = async (r: Response) => {
      try {
        return await r.json();
      } catch {
        return null;
      }
    };
    const upload = async (img: ReturnType<typeof parseClothsyInput>, name: string) => {
      const form = new FormData();
      form.append(
        'file',
        new Blob([img.bytes], { type: img.type }),
        name + (img.type === 'image/jpeg' ? '.jpg' : '.png'),
      );
      const r = await provider('/images', { method: 'POST', headers: auth, body: form });
      const data = await reply(r);
      if (!r.ok || typeof data?.id !== 'string' || !/^img_[A-Za-z0-9_.-]{12,4096}$/.test(data.id)) {
        return { code: clothsyPublicFailure(data?.code, r.status) } as const;
      }
      return { id: data.id as string } as const;
    };
    const fromJob = async (providerId: string, attemptId: string, d: any) => {
      if (!d || d.id !== providerId) return message('provider_unavailable');
      if (d.status === 'failed') {
        const c = clothsyPublicFailure(d.code ?? d.errorCode);
        const code = c === 'provider_unavailable' ? 'generation_failed' : c;
        await db
          .from('clothsy_tryon_attempts')
          .update({ status: 'failed', failure_code: code })
          .eq('id', attemptId)
          .eq('owner_id', owner);
        return message(code);
      }
      if (d.status === 'success') {
        const imageUrl = clothsyResultUrl(d.resultUrl);
        return imageUrl ? json({ status: 'ready', attemptId, imageUrl }) : message('expired');
      }
      return json({ status: 'pending', attemptId });
    };
    const poll = async (attempt: Attempt) => {
      if (attempt.status === 'failed')
        return message(
          publicErrorCodes.has(attempt.failure_code ?? '')
            ? attempt.failure_code!
            : 'generation_failed',
        );
      if (!attempt.provider_id) return json({ status: 'pending', attemptId: attempt.id });
      if (!clothsyUuid.test(attempt.provider_id)) return message('provider_unavailable');
      const r = await provider('/tryons/' + encodeURIComponent(attempt.provider_id), {
        headers: auth,
      });
      const d = await reply(r);
      if (!r.ok)
        return message(r.status === 404 ? 'expired' : clothsyPublicFailure(d?.code, r.status));
      return fromJob(attempt.provider_id, attempt.id, d);
    };
    if (
      payload.action === 'status' &&
      typeof payload.attemptId === 'string' &&
      clothsyUuid.test(payload.attemptId)
    ) {
      const { data: attempt, error } = await db
        .from('clothsy_tryon_attempts')
        .select('id,provider_id,status,failure_code')
        .eq('id', payload.attemptId)
        .eq('owner_id', owner)
        .gte('created_at', new Date(Date.now() - 86400000).toISOString())
        .maybeSingle();
      if (error || !attempt) return message('expired', 404);
      return await poll(attempt);
    }
    if (payload.action !== 'start' || payload.consent !== 'clothsy-selected-v1')
      return message('consent_required', 400);
    let person, garment;
    try {
      person = parseClothsyInput(payload.person);
      garment = parseClothsyInput(payload.garment);
    } catch (e) {
      return message(
        e instanceof Error && e.message === 'image_limit' ? 'image_limit' : 'invalid_image',
        400,
      );
    }
    let title =
      typeof payload.garmentKind === 'string'
        ? (
            {
              top: 'Top or sweater',
              bottom: 'Trousers or skirt',
              dress: 'Dress or jumpsuit',
            } as Record<string, string>
          )[payload.garmentKind]
        : undefined;
    if (!title) return message('select_garment_kind', 400);
    const [a, b] = await Promise.all([mediaDigest(person.bytes), mediaDigest(garment.bytes)]);
    const fingerprint = await mediaDigest(new TextEncoder().encode(a + ':' + b + ':' + title));
    const claim = await db.rpc('claim_clothsy_tryon', {
      p_owner: owner,
      p_fingerprint: fingerprint,
    });
    if (claim.error) return message('staging_setup', 503);
    const attempt = claim.data?.[0] as Attempt | undefined;
    if (!attempt) return message('daily_limit');
    if (attempt.provider_id || attempt.status === 'failed') return await poll(attempt);
    // A retry after a lost response uses the same DB attempt ID as the provider idempotency key.
    const [personId, garmentId] = await Promise.all([
      upload(person, 'model'),
      upload(garment, 'garment'),
    ]);
    if (!('id' in personId) || !('id' in garmentId))
      return message(personId.code ?? garmentId.code ?? 'provider_unavailable');
    const r = await provider('/tryons', {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json', 'Idempotency-Key': attempt.id },
      body: JSON.stringify({
        personImageId: personId.id,
        garmentImageId: garmentId.id,
        title,
        consent: true,
      }),
    });
    const d = await reply(r);
    if (!r.ok) {
      const code = clothsyPublicFailure(d?.code, r.status);
      if (['model_rejected', 'garment_rejected', 'image_rejected'].includes(code))
        await db
          .from('clothsy_tryon_attempts')
          .update({ status: 'failed', failure_code: code })
          .eq('id', attempt.id)
          .eq('owner_id', owner);
      return message(code);
    }
    if (typeof d?.id !== 'string' || !clothsyUuid.test(d.id))
      return message('provider_unavailable');
    const save = await db
      .from('clothsy_tryon_attempts')
      .update({ provider_id: d.id, status: 'pending' })
      .eq('id', attempt.id)
      .eq('owner_id', owner)
      .is('provider_id', null);
    if (save.error) return message('provider_unavailable');
    return await fromJob(d.id, attempt.id, d);
  } catch {
    return message('provider_unavailable');
  }
}
if (import.meta.main) Deno.serve(handler);
