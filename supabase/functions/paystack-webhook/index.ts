import { env, json, settle } from '../_shared/platform.ts';
export async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 1000000) return json({ error: 'Payload too large' }, 413);
    const signature = req.headers.get('x-paystack-signature') ?? '';
    if (!/^[a-f0-9]{128}$/i.test(signature)) return json({ error: 'Invalid signature' }, 401);
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(env('PAYSTACK_SECRET_KEY')),
      { name: 'HMAC', hash: 'SHA-512' },
      false,
      ['verify'],
    );
    const bytes = Uint8Array.from(signature.match(/../g)!, (x) => parseInt(x, 16));
    if (!(await crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(raw))))
      return json({ error: 'Invalid signature' }, 401);
    const event = JSON.parse(raw);
    if (event.event === 'charge.success') {
      if (typeof event.data?.reference !== 'string')
        return json({ error: 'Missing reference' }, 400);
      if (!(await settle(event.data.reference)))
        return json({ error: 'Payment not yet verified' }, 409);
    }
    return json({ received: true });
  } catch (error) {
    console.error('Settlement failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Settlement pending; retry webhook.' }, 500);
  }
}
if (import.meta.main) Deno.serve(handler);
