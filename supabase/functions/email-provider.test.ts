import { emailProvider } from './_shared/emailProvider.ts';
const original = globalThis.fetch;
function assert(value: unknown) {
  if (!value) throw new Error('Email provider assertion failed');
}
Deno.test(
  'Mailjet uses one recipient, stable deduplication and existing plain/HTML template',
  async () => {
    Deno.env.set('EMAIL_PROVIDER', 'mailjet');
    Deno.env.set('EMAIL_FROM', 'TailorMade QA <orders@example.test>');
    Deno.env.set('MAILJET_API_KEY', 'test-key');
    Deno.env.set('MAILJET_SECRET_KEY', 'test-secret');
    const calls: any[] = [];
    globalThis.fetch = (async (input, init) => {
      assert(String(input) === 'https://api.mailjet.com/v3.1/send');
      calls.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({
          Messages: [{ Status: 'success', To: [{ Email: 'qa@example.test', MessageID: 123 }] }],
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    try {
      const send = emailProvider();
      await send({ id: 'same-job', email: 'qa@example.test' });
      await send({ id: 'same-job', email: 'qa@example.test' });
      assert(JSON.stringify(calls[0]) === JSON.stringify(calls[1]));
      const m = calls[0].Messages[0];
      assert(
        m.From.Email === 'orders@example.test' &&
          m.From.Name === 'TailorMade QA' &&
          m.CustomCampaign === 'tailormade-same-job' &&
          m.DeduplicateCampaign === true &&
          m.TrackOpens === 'disabled' &&
          m.TrackClicks === 'disabled' &&
          m.To.length === 1 &&
          m.TextPart &&
          m.HTMLPart,
      );
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            Messages: [{ Status: 'error', Errors: [{ ErrorMessage: 'private provider detail' }] }],
          }),
          { status: 200 },
        )) as typeof fetch;
      let blocked = false;
      try {
        await send({ id: 'same-job', email: 'qa@example.test' });
      } catch {
        blocked = true;
      }
      assert(blocked);
    } finally {
      globalThis.fetch = original;
      for (const key of ['EMAIL_PROVIDER', 'EMAIL_FROM', 'MAILJET_API_KEY', 'MAILJET_SECRET_KEY'])
        Deno.env.delete(key);
    }
  },
);
Deno.test('missing Mailjet configuration never falls back to another configured provider', () => {
  Deno.env.set('EMAIL_PROVIDER', 'mailjet');
  Deno.env.set('EMAIL_FROM', 'orders@example.test');
  Deno.env.set('RESEND_API_KEY', 'different-provider');
  try {
    let blocked = false;
    try {
      emailProvider();
    } catch {
      blocked = true;
    }
    assert(blocked);
  } finally {
    for (const key of ['EMAIL_PROVIDER', 'EMAIL_FROM', 'RESEND_API_KEY']) Deno.env.delete(key);
  }
});

Deno.test(
  'acceptance-only worker cannot release the backlog or choose another recipient',
  async () => {
    const { handler } = await import('./email-worker/index.ts');
    const values = {
      WORKER_SECRET: 'test-worker',
      SUPABASE_URL: 'http://127.0.0.1:54321',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service',
      EMAIL_PROVIDER: 'mailjet',
      EMAIL_FROM: 'orders@example.test',
      MAILJET_API_KEY: 'test-key',
      MAILJET_SECRET_KEY: 'test-secret',
      EMAIL_ACCEPTANCE_ONLY: 'true',
      EMAIL_ACCEPTANCE_TO: 'qa@example.test',
    };
    for (const [key, value] of Object.entries(values)) Deno.env.set(key, value);
    const calls: string[] = [];
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      calls.push(url);
      if (url.endsWith('/rpc/worker_heartbeat'))
        return new Response('null', { headers: { 'Content-Type': 'application/json' } });
      if (url.endsWith('/rpc/claim_email_acceptance_job')) {
        const body = JSON.parse(String(init?.body));
        assert(body.recipient === 'qa@example.test');
        return new Response('[]', { headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error('Unexpected bulk claim or provider call');
    }) as typeof fetch;
    const request = (body: unknown) =>
      new Request('http://example.test', {
        method: 'POST',
        headers: { Authorization: 'Bearer test-worker', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    try {
      assert((await handler(request({}))).status === 400);
      assert(
        (
          await handler(
            request({
              job_id: '00000000-0000-0000-0000-000000000001',
              recipient: 'other@example.test',
            }),
          )
        ).status === 400,
      );
      assert(
        (await handler(request({ job_id: '00000000-0000-0000-0000-000000000001' }))).status === 200,
      );
      assert(calls.filter((url) => url.endsWith('/rpc/claim_email_acceptance_job')).length === 1);
    } finally {
      globalThis.fetch = original;
      for (const key of Object.keys(values)) Deno.env.delete(key);
    }
  },
);
