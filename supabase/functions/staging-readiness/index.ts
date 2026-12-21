import { serviceAuthorized } from '../_shared/serviceAuth.ts';
import { bachsSandboxReadiness } from '../_shared/stagingReadiness.ts';
export async function handler(req: Request) {
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
    });
  if (Deno.env.get('SUPABASE_URL') !== 'https://rlrwcwrkwtwlunpxlzuw.supabase.co')
    return reply({ error: 'Staging only' }, 404);
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  if (!(await serviceAuthorized(req))) return reply({ error: 'Unauthorized' }, 401);
  return reply({
    read_only: true,
    payments: await bachsSandboxReadiness(),
    email: {
      provider: Deno.env.get('EMAIL_PROVIDER') || 'resend',
      mailjet_key: !!Deno.env.get('MAILJET_API_KEY'),
      mailjet_secret: !!Deno.env.get('MAILJET_SECRET_KEY'),
      sender: !!Deno.env.get('EMAIL_FROM'),
    },
    erasure: {
      enabled: Deno.env.get('MEDIA_S3_ERASURE_ENABLED') === 'true',
      credentials:
        !!Deno.env.get('MEDIA_ERASURE_AWS_ACCESS_KEY_ID') &&
        !!Deno.env.get('MEDIA_ERASURE_AWS_SECRET_ACCESS_KEY'),
    },
  });
}
if (import.meta.main) Deno.serve(handler);
