import { env, json, service } from '../_shared/platform.ts';
import { settleAttempt, verifyHmac, type Attempt } from '../_shared/payments.ts';
export async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 1000000) return json({ error: 'Payload too large' }, 413);
    const fields = (req.headers.get('X-Bachs-Signature-V2') ?? '')
      .split(',')
      .map((v) => v.trim().split('='));
    const timestamp = fields.find(([k]) => k === 't')?.[1] ?? '';
    if (!/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300)
      return json({ error: 'Invalid signature timestamp' }, 401);
    let valid = false;
    for (const [key, value] of fields)
      if (
        key === 'v1' &&
        (await verifyHmac(env('BACHS_WEBHOOK_SECRET'), `${timestamp}.${raw}`, value))
      )
        valid = true;
    if (!valid) return json({ error: 'Invalid signature' }, 401);
    const event = JSON.parse(raw);
    if (event.organization_id !== env('BACHS_ACCOUNT_ID'))
      return json({ error: 'Account mismatch' }, 401);
    if (!['collection.succeeded', 'checkout.completed'].includes(event.type))
      return json({ received: true });
    if (typeof event.id !== 'string' || typeof event.data?.checkout_id !== 'string')
      return json({ error: 'Missing event identity' }, 400);
    const { data: p, error } = await service()
      .from('payments')
      .select('*')
      .eq('provider', 'bachs')
      .eq('checkout_id', event.data.checkout_id)
      .maybeSingle();
    // Retry if webhook raced checkout persistence. Never bind an unverified webhook to an order.
    if (error || !p) return json({ error: 'Checkout persistence pending' }, 409);
    const result = await settleAttempt(
      p as Attempt,
      event.id,
      typeof event.data.charge_id === 'string' ? event.data.charge_id : undefined,
    );
    if (!result.paid) return json({ error: 'Payment verification pending' }, 409);
    return json({ received: true });
  } catch {
    console.error('Bachs verification failed');
    return json({ error: 'Verification pending' }, 500);
  }
}
if (import.meta.main) Deno.serve(handler);
