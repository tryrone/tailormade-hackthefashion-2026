import { createClient } from 'npm:@supabase/supabase-js@2';
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}
export const service = () =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
export async function paystack(path: string, options: RequestInit = {}) {
  const response = await fetch(`https://api.paystack.co${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${env('PAYSTACK_SECRET_KEY')}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json();
  if (!response.ok || !body.status)
    throw new Error('Payment provider unavailable. Please retry or contact support.');
  return body.data;
}
export async function settle(reference: string) {
  const data = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (data.status !== 'success' || data.reference !== reference) return false;
  const { error } = await service().rpc('settle_payment', {
    ref: reference,
    verified_amount: data.amount,
    verified_currency: data.currency,
    verified_fees: typeof data.fees === 'number' ? data.fees : 0,
  });
  if (error) throw error;
  return true;
}
