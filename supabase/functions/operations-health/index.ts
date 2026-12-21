import { env, json, service } from '../_shared/platform.ts';
export async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (req.headers.get('Authorization') !== `Bearer ${env('WORKER_SECRET')}`)
    return json({ error: 'Unauthorized' }, 401);
  const { data, error } = await service().rpc('operations_health');
  if (error) return json({ error: 'Health unavailable' }, 503);
  const unhealthy = Object.entries(data).some(
    ([key, value]) => key !== 'paid_ordering_enabled' && Number(value) > 0,
  );
  return json({ healthy: !unhealthy, ...data }, unhealthy ? 503 : 200);
}
if (import.meta.main) Deno.serve(handler);
