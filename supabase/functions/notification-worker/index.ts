import { observedWorker } from '../_shared/workerHealth.ts';
import { env, json, service } from '../_shared/platform.ts';

const receiptDelay = 15 * 60_000;
const receiptLifetime = 23 * 60 * 60_000;
const after = (ms: number) => new Date(Date.now() + ms).toISOString();

async function expo(path: 'send' | 'getReceipts', payload: unknown) {
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  const response = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.errors?.[0]?.code ?? `Expo HTTP ${response.status}`);
  return result.data;
}

async function removeInvalidToken(
  db: ReturnType<typeof service>,
  token: string,
  owner: string,
  claimedAt: string,
) {
  const { error } = await db
    .from('push_tokens')
    .delete()
    .eq('token', token)
    .eq('user_id', owner)
    .lte('created_at', claimedAt);
  if (error) throw new Error('Invalid push token cleanup failed');
}

async function checkReceipts(db: ReturnType<typeof service>) {
  const now = after(0);
  const { data: jobs, error } = await db
    .from('push_outbox')
    .select('id, token, expo_ticket_id, claimed_at, notifications!inner(user_id)')
    .eq('status', 'sent')
    .not('expo_ticket_id', 'is', null)
    .is('receipt_checked_at', null)
    .lte('next_attempt', now)
    .order('next_attempt')
    .limit(100);
  if (error) throw new Error('Push receipt queue unavailable');
  if (!jobs.length) return;

  const receipts = await expo('getReceipts', { ids: jobs.map((job) => job.expo_ticket_id) });
  if (!receipts || typeof receipts !== 'object' || Array.isArray(receipts))
    throw new Error('Missing Expo push receipt response');
  const results = await Promise.allSettled(
    jobs.map(async (job) => {
      const receipt = receipts[job.expo_ticket_id];
      const expired = Date.now() - Date.parse(job.claimed_at) >= receiptLifetime;
      const error =
        receipt?.status === 'error'
          ? (receipt.details?.error ?? 'ExpoReceiptError')
          : !receipt && expired
            ? 'ExpoReceiptMissing'
            : null;
      if (error === 'DeviceNotRegistered') {
        const recipient = Array.isArray(job.notifications)
          ? job.notifications[0]
          : job.notifications;
        await removeInvalidToken(db, job.token, recipient.user_id, job.claimed_at);
      }
      const { error: saveError } = await db
        .from('push_outbox')
        .update(
          receipt || expired
            ? { status: error ? 'failed' : 'sent', receipt_checked_at: now, last_error: error }
            : { next_attempt: after(receiptDelay) },
        )
        .eq('id', job.id)
        .eq('status', 'sent')
        .is('receipt_checked_at', null);
      if (saveError) throw new Error('Push receipt could not be saved');
    }),
  );
  if (results.some((result) => result.status === 'rejected'))
    throw new Error('Some push receipts could not be processed');
}

async function runWorker(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (req.headers.get('Authorization') !== `Bearer ${env('WORKER_SECRET')}`)
    return json({ error: 'Unauthorized' }, 401);
  const db = service();
  const { error: expiryError } = await db.rpc('expire_reservations');
  if (expiryError) return json({ error: 'Reservation expiry failed' }, 500);
  const { error: reminderError } = await db.rpc('queue_reminders');
  if (reminderError) return json({ error: 'Reminder queue failed' }, 500);
  // Recover leases after interrupted invocations. An at-least-once push is possible after a crash.
  const { error: leaseError } = await db
    .from('push_outbox')
    .update({ status: 'pending' })
    .eq('status', 'sending')
    .lt('claimed_at', new Date(Date.now() - 10 * 60000).toISOString());
  if (leaseError) return json({ error: 'Push lease recovery failed' }, 500);
  const { data: jobs, error } = await db
    .from('push_outbox')
    .select('*, notifications(body, user_id, order_id, ticket_id, preview_id, read_at)')
    .eq('status', 'pending')
    .lte('next_attempt', new Date().toISOString())
    .order('next_attempt')
    .limit(20);
  if (error) return json({ error: 'Queue unavailable' }, 500);
  let sent = 0;
  const results = await Promise.allSettled(
    (jobs ?? []).map(async (job) => {
      const claimedAt = after(0);
      const { data: claimed, error: claimError } = await db
        .from('push_outbox')
        .update({ status: 'sending', claimed_at: claimedAt })
        .eq('id', job.id)
        .eq('status', 'pending')
        .select('id');
      if (claimError) throw new Error('Push lease could not be claimed');
      if (!claimed?.length) return;
      const { notifications: notice } = job;
      const save = async (values: Record<string, unknown>) => {
        const { error } = await db
          .from('push_outbox')
          .update(values)
          .eq('id', job.id)
          .eq('status', 'sending')
          .eq('claimed_at', claimedAt);
        if (error) throw new Error('Push job could not be saved');
      };
      let ticketId: string;
      try {
        if (notice.read_at) {
          await save({ status: 'cancelled' });
          return;
        }
        // A shared device may have changed accounts since this job was queued.
        const [token, profile] = await Promise.all([
          db
            .from('push_tokens')
            .select('user_id')
            .eq('token', job.token)
            .eq('user_id', notice.user_id)
            .maybeSingle(),
          db
            .from('profiles')
            .select('reminders, disabled_at')
            .eq('id', notice.user_id)
            .maybeSingle(),
        ]);
        if (token.error || profile.error) throw new Error('Push recipient lookup failed');
        if (
          !token.data ||
          !profile.data ||
          profile.data.disabled_at ||
          (!notice.order_id && !notice.ticket_id && !profile.data.reminders)
        ) {
          await save({ status: 'cancelled' });
          return;
        }
        const { data: allowed, error: preferenceError } = await db.rpc('maker_alert_allowed', {
          recipient: notice.user_id,
          body_text: notice.body,
        });
        if (preferenceError) throw new Error('Alert preferences unavailable');
        if (!allowed) {
          await save({ status: 'cancelled' });
          return;
        }
        const response = await expo('send', {
          to: job.token,
          title: 'TailorMade',
          body: notice.body,
          sound: 'default',
          channelId: 'default',
          data: {
            notification_id: job.notification_id,
            order_id: notice.order_id,
            ticket_id: notice.ticket_id,
            preview_id: notice.preview_id,
          },
        });
        const ticket = Array.isArray(response) ? response[0] : response;
        if (ticket?.status !== 'ok' || typeof ticket.id !== 'string' || !ticket.id)
          throw new Error(ticket?.details?.error ?? 'Push ticket missing');
        ticketId = ticket.id;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Push failed';
        if (message === 'DeviceNotRegistered')
          await removeInvalidToken(db, job.token, notice.user_id, claimedAt);
        await save({
          status: job.attempts >= 4 || message === 'DeviceNotRegistered' ? 'failed' : 'pending',
          attempts: job.attempts + 1,
          last_error: message,
          next_attempt: new Date(Date.now() + Math.pow(2, job.attempts + 1) * 60000).toISOString(),
        });
        return;
      }
      await save({
        status: 'sent',
        attempts: job.attempts + 1,
        expo_ticket_id: ticketId,
        last_error: null,
        next_attempt: after(receiptDelay),
      });
      sent++;
    }),
  );
  // Check older tickets after processing sends so an Expo receipt outage cannot stall new pushes.
  try {
    await checkReceipts(db);
  } catch {
    return json({ error: 'Push receipt check failed', sent }, 500);
  }
  if (results.some((result) => result.status === 'rejected'))
    return json({ error: 'Some push jobs could not be processed', sent }, 500);
  return json({ sent });
}
export async function handler(req: Request) {
  return observedWorker('notification-worker', req, runWorker);
}
if (import.meta.main) Deno.serve(handler);
