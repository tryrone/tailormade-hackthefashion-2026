import { createClient } from 'npm:@supabase/supabase-js@2';
import { cors, env, json } from '../_shared/platform.ts';
import { serviceAuthorized } from '../_shared/serviceAuth.ts';
import { runClothsyDemo } from '../_shared/clothsyDemo.ts';

export async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  // Keep the live preset off by default. Never accept photos, URLs or job IDs from the app.
  if (Deno.env.get('CLOTHSY_DEMO_ENABLED') !== 'true')
    return json({ error: 'Preview disabled' }, 404);
  const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ error: 'Unauthorized' }, 401);
  try {
    const serverCheck = await serviceAuthorized(req);
    if (!serverCheck) {
      const scoped = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await scoped.auth.getUser(token);
      if (error || !data.user) return json({ error: 'Unauthorized' }, 401);
      if (data.user.id !== env('CLOTHSY_DEMO_TEST_USER_ID'))
        return json({ error: 'Not available' }, 403);
    }
    if (Deno.env.get('CLOTHSY_DEMO_ASSET_RIGHTS_CONFIRMED') !== 'true')
      return json({ status: 'unavailable' });
    const events: Array<[string, string | number]> = [];
    const result = await runClothsyDemo(
      {
        apiKey: env('CLOTHSY_API_KEY'),
        idempotencyKey: env('CLOTHSY_DEMO_PRESET_UUID'),
        personUrl: Deno.env.get('CLOTHSY_DEMO_PERSON_URL'),
        personId: Deno.env.get('CLOTHSY_DEMO_PERSON_ID'),
        garmentUrl: Deno.env.get('CLOTHSY_DEMO_GARMENT_URL'),
        garmentId: Deno.env.get('CLOTHSY_DEMO_GARMENT_ID'),
      },
      serverCheck ? { trace: (kind, value) => events.push([kind, value]) } : {},
    );
    return json(serverCheck ? { ...result, events } : result);
  } catch {
    return json({ status: 'unavailable' });
  }
}
if (import.meta.main) Deno.serve(handler);
