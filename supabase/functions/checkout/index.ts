import { cors, json, service } from '../_shared/platform.ts';
import {
  chosenProvider,
  accountFor,
  providers,
  settleAttempt,
  type Attempt,
} from '../_shared/payments.ts';
export async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    if (!token) return json({ error: 'Sign in first.' }, 401);
    const db = service();
    const {
      data: { user },
      error,
    } = await db.auth.getUser(token);
    if (error || !user?.email_confirmed_at)
      return json({ error: 'Verified account required.' }, 401);
    const { order_id } = await req.json();
    if (typeof order_id !== 'string' || !/^[a-f0-9-]{36}$/i.test(order_id))
      return json({ error: 'Invalid order' }, 400);
    const provider = chosenProvider();
    const { data, error: prepError } = await db.rpc('prepare_provider_checkout', {
      customer: user.id,
      oid: order_id,
      chosen_provider: provider,
      account_id: accountFor(provider),
    });
    if (prepError) return json({ error: prepError.message }, 409);
    const p = data as Attempt;
    if (p.checkout_id) {
      const result = await settleAttempt(p);
      if (result.paid) return json({ error: 'Payment verified. Refresh your order.' }, 409);
      if (result.terminal) {
        const { error } = await db.rpc('close_payment_attempt', {
          ref: p.reference,
          expected_provider: provider,
          expected_checkout: p.checkout_id,
        });
        if (error) throw error;
        return json(
          { error: 'Payment session expired and was reconciled. Retry for a fresh session.' },
          409,
        );
      }
      if (p.session_expires_at && Date.parse(p.session_expires_at) <= Date.now())
        return json(
          { error: 'Payment is still being reconciled. Contact support before retrying.' },
          409,
        );
      return json({ authorization_url: p.checkout_url, reference: p.reference });
    }
    // Never resubmit an old uncertain write beyond the provider's idempotency retention.
    if (Date.parse(p.created_at) < Date.now() - 23 * 3600000)
      return json({ error: 'An earlier checkout needs operator reconciliation.' }, 409);
    const checkout = await providers[provider].create(p);
    const { error: saveError } = await db
      .from('payments')
      .update(checkout)
      .eq('reference', p.reference);
    if (saveError) throw saveError;
    return json({ authorization_url: checkout.checkout_url, reference: p.reference });
  } catch {
    console.error('Checkout failed; reconcile the persisted attempt before replacing it.');
    return json({ error: 'Checkout unavailable. Retry or contact support.' }, 502);
  }
}
if (import.meta.main) Deno.serve(handler);
