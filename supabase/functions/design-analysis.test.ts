import { handler, validateAnalysis, analysisSchema } from './design-analysis/index.ts';
import { defaultGarmentDesign } from '../../packages/core/src/garmentDesign.ts';
const original = globalThis.fetch;
const equal = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('Assertion failed');
};
Deno.test('analysis validates strict category output and rejects generated instructions', () => {
  equal(
    validateAnalysis(
      { supported: true, explanation: 'Solid polo.', design: defaultGarmentDesign('shirt') },
      'shirt',
    ).supported,
    true,
  );
  for (const value of [
    { supported: true, explanation: 'Wrong category', design: defaultGarmentDesign('dress') },
    { supported: false, explanation: 'Unsupported', design: defaultGarmentDesign('shirt') },
    {
      supported: true,
      explanation: 'Run this',
      design: { ...defaultGarmentDesign('shirt'), code: 'run.py' },
    },
    { supported: true, explanation: '', design: defaultGarmentDesign('shirt') },
  ]) {
    let rejected = false;
    try {
      validateAnalysis(value, 'shirt');
    } catch {
      rejected = true;
    }
    equal(rejected, true);
  }
  equal(analysisSchema('dress').additionalProperties, false);
});
Deno.test(
  'analysis worker requires secret and configured key before claiming or exporting',
  async () => {
    Deno.env.set('WORKER_SECRET', 'test-secret');
    Deno.env.delete('OPENAI_API_KEY');
    let calls = 0;
    globalThis.fetch = (() => {
      calls++;
      throw new Error('Unexpected fetch');
    }) as typeof fetch;
    try {
      equal((await handler(new Request('https://test.invalid', { method: 'POST' }))).status, 401);
      equal(
        (
          await handler(
            new Request('https://test.invalid', {
              method: 'POST',
              headers: { Authorization: 'Bearer test-secret' },
            }),
          )
        ).status,
        503,
      );
      equal(calls, 0);
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'analysis sends only image/category, strict schema and store=false; binds completion lease',
  async () => {
    Deno.env.set('SUPABASE_URL', 'http://127.0.0.1:54321');
    Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test');
    Deno.env.set('WORKER_SECRET', 'test-secret');
    Deno.env.set('OPENAI_API_KEY', 'fake-key');
    let providerCalls = 0;
    let completed = false;
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      const result = (v: unknown) =>
        new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } });
      if (url.includes('/rpc/claim_design_analysis'))
        return result({
          id: 'a',
          token: 'lease',
          path: 'owned-reference',
          garment: 'shirt',
          model: 'gpt-4.1-mini-2025-04-14',
        });
      if (url.includes('/storage/v1/object/'))
        return new Response(new Uint8Array([255, 216, 255, 0]));
      if (url === 'https://api.openai.com/v1/responses') {
        providerCalls++;
        const body = JSON.parse(String(init?.body));
        equal(body.store, false);
        equal(body.text.format.strict, true);
        if (/measurements|customer_id|snapshot/.test(JSON.stringify(body.input)))
          throw new Error('Private fields exported');
        return result({
          status: 'completed',
          output: [
            {
              content: [
                {
                  type: 'output_text',
                  text: JSON.stringify({
                    supported: true,
                    explanation: 'Solid polo.',
                    design: defaultGarmentDesign('shirt'),
                  }),
                },
              ],
            },
          ],
        });
      }
      if (url.includes('/reference_design_analyses?')) {
        if (!url.includes('token=eq.lease') || !url.includes('lease_until=gt.'))
          throw new Error('Missing lease guard');
        completed = JSON.parse(String(init?.body)).status === 'ready';
        return result([]);
      }
      throw new Error('Unexpected network target');
    }) as typeof fetch;
    try {
      equal(
        await (
          await handler(
            new Request('https://test.invalid', {
              method: 'POST',
              headers: { Authorization: 'Bearer test-secret' },
            }),
          )
        ).json(),
        { processed: 1 },
      );
      equal(providerCalls, 1);
      equal(completed, true);
    } finally {
      globalThis.fetch = original;
      Deno.env.delete('OPENAI_API_KEY');
    }
  },
);
