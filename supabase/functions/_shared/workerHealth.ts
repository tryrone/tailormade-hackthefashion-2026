import { json, service } from './platform.ts';
/** Record only authenticated invocations, without credentials, payloads or provider errors. */
export async function observedWorker(
  name: string,
  req: Request,
  run: (req: Request) => Promise<Response>,
): Promise<Response> {
  const secret = Deno.env.get('WORKER_SECRET');
  if (req.method !== 'POST' || !secret || req.headers.get('Authorization') !== `Bearer ${secret}`)
    return run(req);
  const db = service(),
    attempt = crypto.randomUUID();
  const started = await db.rpc('worker_heartbeat', { worker: name, attempt, status_code: null });
  if (started.error) return json({ error: 'Worker monitoring unavailable' }, 503);
  let response: Response;
  try {
    response = await run(req);
  } catch {
    response = json({ error: 'Worker execution failed' }, 500);
  }
  const completed = await db.rpc('worker_heartbeat', {
    worker: name,
    attempt,
    status_code: response.status,
  });
  return completed.error
    ? json({ error: 'Worker completion monitoring unavailable' }, 503)
    : response;
}
