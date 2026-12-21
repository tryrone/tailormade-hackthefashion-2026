import { observedWorker } from '../_shared/workerHealth.ts';
import { emailProvider } from '../_shared/emailProvider.ts';
import { env, json, service } from '../_shared/platform.ts';
async function runWorker(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (req.headers.get('Authorization') !== `Bearer ${env('WORKER_SECRET')}`)
    return json({ error: 'Unauthorized' }, 401);
  let send;
  try {
    send = emailProvider();
  } catch {
    return json({ error: 'Email provider is not configured' }, 503);
  }
  const db = service();
  const acceptanceOnly = Deno.env.get('EMAIL_ACCEPTANCE_ONLY') === 'true';
  let acceptanceJob: string | undefined;
  if (acceptanceOnly) {
    const recipient = Deno.env.get('EMAIL_ACCEPTANCE_TO');
    if (!recipient) return json({ error: 'Acceptance recipient is not configured' }, 503);
    try {
      const body = await req.json();
      if (
        typeof body.job_id !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(body.job_id) ||
        Object.keys(body).some((key) => key !== 'job_id')
      )
        return json({ error: 'One acceptance job is required' }, 400);
      acceptanceJob = body.job_id;
    } catch {
      return json({ error: 'One acceptance job is required' }, 400);
    }
  }
  const { data: jobs, error } = acceptanceOnly
    ? await db.rpc('claim_email_acceptance_job', {
        job_id: acceptanceJob,
        recipient: Deno.env.get('EMAIL_ACCEPTANCE_TO'),
      })
    : await db.rpc('claim_email_jobs');
  if (error) return json({ error: 'Email queue unavailable' }, 500);
  let sent = 0;
  for (const job of jobs ?? []) {
    try {
      await send(job);
      const { error: saveError } = await db
        .from('email_outbox')
        .update({ status: 'sent', last_error: null })
        .eq('id', job.id)
        .eq('status', 'sending');
      if (saveError) throw new Error('Email state save failed');
      sent++;
    } catch {
      await db
        .from('email_outbox')
        .update({
          status: job.attempts >= 5 ? 'failed' : 'pending',
          next_attempt: new Date(
            Date.now() + Math.min(3600, 60 * 2 ** job.attempts) * 1000,
          ).toISOString(),
          last_error: 'Delivery failed; inspect provider and worker logs.',
        })
        .eq('id', job.id)
        .eq('status', 'sending');
    }
  }
  return json({ sent });
}
export async function handler(req: Request) {
  return observedWorker('email-worker', req, runWorker);
}
if (import.meta.main) Deno.serve(handler);
