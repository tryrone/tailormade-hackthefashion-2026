import { createClient } from 'npm:@supabase/supabase-js@2';
import { env } from './platform.ts';
/** Accept only the server credential or a service JWT verified by this project's API. */
export async function serviceAuthorized(req: Request): Promise<boolean> {
  const authorization = req.headers.get('Authorization');
  if (!authorization || authorization.length > 4096 || !/^Bearer \S+$/.test(authorization))
    return false;
  const internal = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (internal && authorization === `Bearer ${internal}`) return true;
  try {
    const scoped = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await scoped
      .rpc('media_service_authorized')
      .abortSignal(AbortSignal.timeout(10000));
    return !error && data === true;
  } catch {
    return false;
  }
}
