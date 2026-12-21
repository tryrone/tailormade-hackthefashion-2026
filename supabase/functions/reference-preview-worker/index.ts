import { observedWorker } from '../_shared/workerHealth.ts';
import { json, service } from '../_shared/platform.ts';
/** Manual preparation only. No unvalidated provider, customer-photo export, or billable retry. */
async function runWorker(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'Unauthorized' }, 401);
  const secret = Deno.env.get('WORKER_SECRET');
  if (!secret) return json({ error: 'Worker configuration unavailable' }, 503);
  if (authorization !== `Bearer ${secret}`) return json({ error: 'Unauthorized' }, 401);
  const db = service();
  const { data: jobs, error } = await db.rpc('claim_reference_previews');
  if (error) return json({ error: 'Preview queue unavailable' }, 500);
  let review = 0;
  for (const job of jobs ?? []) {
    const { data, error } = await db
      .from('reference_preview_jobs')
      .update({
        status: 'review',
        revision: job.revision + 1,
        reason: 'Awaiting operator garment preparation and quality review.',
      })
      .eq('id', job.id)
      .eq('status', 'processing')
      .eq('revision', job.revision)
      .select('id');
    if (error) return json({ error: 'Preview transition failed' }, 500);
    review += data?.length ?? 0;
  }
  return json({ review, provider_dispatch_enabled: false });
}
export async function handler(req: Request) {
  return observedWorker('reference-preview-worker', req, runWorker);
}
if (import.meta.main) Deno.serve(handler);
