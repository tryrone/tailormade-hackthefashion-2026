import { env, service } from './platform.ts';
export type Provider = 'bachs' | 'korapay';
export type Attempt = {
  reference: string;
  provider: Provider;
  provider_account: string;
  order_id: string;
  amount: number;
  amount_kobo: number;
  email: string;
  checkout_id: string | null;
  checkout_url: string | null;
  session_expires_at: string | null;
  created_at: string;
  reservation_expires_at: string;
};
export function koboToDecimal(value: number | string): string {
  const n = BigInt(value);
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Invalid money amount');
  return `${n / 100n}.${String(n % 100n).padStart(2, '0')}`;
}
export function decimalToKobo(value: unknown): number {
  const s = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error('Invalid provider money amount');
  const [whole, fraction = ''] = s.split('.');
  const n = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Unsafe money amount');
  return Number(n);
}
export function chosenProvider(): Provider {
  const p = Deno.env.get('PAYMENT_PROVIDER') ?? 'bachs';
  if (p !== 'bachs' && p !== 'korapay') throw new Error('Unsupported payment provider');
  return p;
}
export function accountFor(p: Provider) {
  return env(p === 'bachs' ? 'BACHS_ACCOUNT_ID' : 'KORAPAY_ACCOUNT_ID');
}
async function request(p: Provider, path: string, init: RequestInit = {}) {
  const key = env(p === 'bachs' ? 'BACHS_API_KEY' : 'KORAPAY_SECRET_KEY');
  const base =
    p === 'bachs'
      ? key.startsWith('sk_sandbox_')
        ? 'https://sandbox-api.bachs.io'
        : key.startsWith('sk_live_')
          ? 'https://api.bachs.io'
          : ''
      : 'https://api.korapay.com/merchant/api/v1';
  if (!base) throw new Error('Invalid provider key environment');
  const response = await fetch(base + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json();
  if (!response.ok || body.status === false)
    throw new Error(`Payment provider request failed (${response.status})`);
  return p === 'korapay' ? body.data : body;
}
export function validateCheckoutURL(value: string, p: Provider) {
  const u = new URL(value);
  const host =
    p === 'bachs'
      ? env('BACHS_API_KEY').startsWith('sk_sandbox_')
        ? 'sandbox-checkout.bachs.io'
        : 'checkout.bachs.io'
      : 'checkout.korapay.com';
  if (u.protocol !== 'https:' || u.hostname !== host || u.port || u.username || u.password)
    throw new Error('Invalid provider checkout URL');
  return value;
}
export const providers = {
  bachs: {
    async create(p: Attempt) {
      const account = await request('bachs', '/v1/accounts/me');
      if (
        account.id !== p.provider_account ||
        !account.is_active ||
        !account.balance_currencies?.includes('NGN') ||
        account.fee_handling !== 'account_pays_fee' ||
        !account.enabled_payment_methods?.NGN_BANK_TRANSFER?.enabled ||
        !account.enabled_payment_methods?.NGN_CARD?.enabled
      )
        throw new Error(
          'Activate NGN methods and merchant-paid fees on the configured Bachs account',
        );
      const callback = new URL(env('PAYMENT_CALLBACK_URL'));
      if (callback.protocol !== 'https:') throw new Error('HTTPS return page required');
      callback.searchParams.set('order_id', p.order_id);
      // Fixed lifetime and body across retries: Bachs binds the idempotency key to the full input.
      const data = await request('bachs', '/v1/checkout-sessions', {
        method: 'POST',
        headers: { 'Idempotency-Key': p.reference },
        body: JSON.stringify({
          pricing: { currency: 'NGN', amount: koboToDecimal(p.amount_kobo) },
          billing_currency: 'NGN',
          customer: { email: p.email },
          reference: p.reference,
          metadata: { order_id: p.order_id },
          payment_method_types: ['NGN_CARD', 'NGN_BANK_TRANSFER'],
          expires_in_minutes: 60,
          success_url: callback.toString(),
          cancel_url: callback.toString(),
        }),
      });
      return {
        checkout_id: data.checkout_id,
        checkout_url: validateCheckoutURL(data.checkout_url, 'bachs'),
        session_expires_at: data.expires_at,
      };
    },
    async inspect(p: Attempt, chargeId?: string) {
      const account = await request('bachs', '/v1/accounts/me');
      if (account.id !== p.provider_account) throw new Error('Provider account mismatch');
      const session = p.checkout_id
        ? await request('bachs', `/v1/checkout-sessions/${encodeURIComponent(p.checkout_id)}`)
        : null;
      const id = chargeId ?? session?.charge?.payment_id;
      const payment = id ? await request('bachs', `/v1/payments/${encodeURIComponent(id)}`) : null;
      if (session && session.reference !== p.reference)
        throw new Error('Session reference mismatch');
      if (!payment)
        return {
          paid: false,
          terminal: ['expired', 'cancelled'].includes(session?.status) && !session?.charge,
        };
      if (
        payment.payment_id !== id ||
        payment.reference !== p.reference ||
        (p.checkout_id && payment.checkout_id !== p.checkout_id)
      )
        throw new Error('Payment reference mismatch');
      const paid = payment.status === 'succeeded';
      return {
        paid,
        terminal:
          !paid &&
          ['expired', 'cancelled', 'failed'].includes(payment.status) &&
          ['expired', 'cancelled'].includes(session?.status),
        payment_id: id,
        session_id: payment.checkout_id,
        amount: decimalToKobo(payment.amount_paid ?? payment.amount),
        currency: payment.currency,
        fees: payment.fees?.currency === 'NGN' ? decimalToKobo(payment.fees.amount) : 0,
      };
    },
  },
  korapay: {
    async create(p: Attempt) {
      const callback = new URL(env('PAYMENT_CALLBACK_URL'));
      if (callback.protocol !== 'https:') throw new Error('HTTPS return page required');
      callback.searchParams.set('order_id', p.order_id);
      const data = await request('korapay', '/charges/initialize', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(koboToDecimal(p.amount_kobo)),
          currency: 'NGN',
          reference: p.reference,
          customer: { email: p.email },
          redirect_url: callback.toString(),
          notification_url: `${env('SUPABASE_URL')}/functions/v1/korapay-webhook`,
          channels: ['bank_transfer', 'card'],
          merchant_bears_cost: true,
        }),
      });
      if (data.reference !== p.reference) throw new Error('Checkout reference mismatch');
      return {
        checkout_id: p.reference,
        checkout_url: validateCheckoutURL(data.checkout_url, 'korapay'),
        session_expires_at: null,
      };
    },
    async inspect(p: Attempt) {
      const data = await request('korapay', `/charges/${encodeURIComponent(p.reference)}`);
      if (data.reference !== p.reference) throw new Error('Payment reference mismatch');
      return {
        paid: data.status === 'success',
        terminal: false,
        payment_id: String(data.reference),
        session_id: p.reference,
        amount: decimalToKobo(data.amount),
        currency: data.currency,
        fees: decimalToKobo(data.fee ?? 0),
      };
    },
  },
};
export async function settleAttempt(p: Attempt, eventId?: string, chargeId?: string) {
  const result = await providers[p.provider].inspect(p, chargeId);
  if (!result.paid) return result;
  if (
    p.provider_account !== accountFor(p.provider) ||
    result.currency !== 'NGN' ||
    result.amount !== p.amount_kobo
  )
    throw new Error('Verified payment account/amount/currency mismatch');
  const { error } = await service().rpc('settle_provider_payment', {
    ref: p.reference,
    expected_provider: p.provider,
    expected_account: p.provider_account,
    session_id: result.session_id,
    payment_id: result.payment_id,
    verified_amount: result.amount,
    verified_currency: result.currency,
    verified_fees: result.fees,
    event_id: eventId ?? null,
  });
  if (error) throw error;
  return result;
}
export async function verifyHmac(secret: string, message: string, signature: string) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify(
    'HMAC',
    key,
    Uint8Array.from(signature.match(/../g)!, (x) => parseInt(x, 16)),
    new TextEncoder().encode(message),
  );
}
