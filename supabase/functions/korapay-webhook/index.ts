import { env, json, service } from '../_shared/platform.ts';
import { settleAttempt, verifyHmac, type Attempt } from '../_shared/payments.ts';
export async function handler(req: Request) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 1000000) return json({ error: 'Payload too large' }, 413);
    const event = JSON.parse(raw);
    if (
      !(await verifyHmac(
        env('KORAPAY_SECRET_KEY'),
        JSON.stringify(event.data),
        req.headers.get('x-korapay-signature') ?? '',
      ))
    )
      return json({ error: 'Invalid signature' }, 401);
    if (event.event !== 'charge.success') return json({ received: true });
    if (typeof event.data?.reference !== 'string') return json({ error: 'Missing reference' }, 400);
    const { data: p, error } = await service()
      .from('payments')
      .select('*')
      .eq('provider', 'korapay')
      .eq('reference', event.data.reference)
      .maybeSingle();
    if (error || !p) return json({ error: 'Unknown attempt' }, 409);
    const result = await settleAttempt(p as Attempt, `charge.success:${p.reference}`);
    return result.paid ? json({ received: true }) : json({ error: 'Verification pending' }, 409);
  } catch {
    console.error('Korapay verification failed');
    return json({ error: 'Verification pending' }, 500);
  }
}
if (import.meta.main) Deno.serve(handler);
