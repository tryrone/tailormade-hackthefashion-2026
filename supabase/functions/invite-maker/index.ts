import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, env, json, service } from '../_shared/platform.ts';
export async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization) return json({ error: 'Sign in first.' }, 401);
    const actor = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const { data: auth, error: authError } = await actor.auth.getUser();
    if (authError || !auth.user?.email_confirmed_at)
      return json({ error: 'Verified administrator required.' }, 401);
    const { data: allowed, error: accessError } = await actor.rpc('is_admin');
    if (accessError || allowed !== true) return json({ error: 'Administrator MFA required.' }, 403);
    const { email, name } = await req.json();
    if (
      typeof email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof name !== 'string' ||
      name.trim().length < 2
    )
      return json({ error: 'Enter a name and valid email.' }, 400);
    const redirectTo = env('MAKER_INVITE_REDIRECT_URL');
    if (!redirectTo.startsWith('https://'))
      throw new Error('Configure an HTTPS invitation callback.');
    const { data, error } = await service().auth.admin.inviteUserByEmail(
      email.trim().toLowerCase(),
      { data: { name: name.trim() }, redirectTo },
    );
    if (error || !data.user)
      return json(
        {
          error:
            'Invitation unavailable. For an existing account, use its account ID to onboard it.',
        },
        409,
      );
    const { error: registrationError } = await actor.rpc('command', {
      action: 'onboard_maker',
      payload: { user_id: data.user.id, request_id: crypto.randomUUID() },
    });
    if (registrationError)
      return json(
        {
          error: `Invitation sent, but onboarding needs recovery. Add account ID ${data.user.id} in Makers.`,
        },
        409,
      );
    return json({ id: data.user.id });
  } catch {
    return json({ error: 'Invitation unavailable. Check server configuration.' }, 502);
  }
}
if (import.meta.main) Deno.serve(handler);
