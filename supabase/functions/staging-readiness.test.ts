import { bachsSandboxReadiness } from './_shared/stagingReadiness.ts';
Deno.test('sandbox preflight refuses live credentials before any provider call', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  Deno.env.set('BACHS_API_KEY', 'sk_live_test_only');
  Deno.env.set('BACHS_ACCOUNT_ID', 'test-account');
  globalThis.fetch = (() => {
    calls++;
    throw new Error('must not call live provider');
  }) as typeof fetch;
  try {
    const result = await bachsSandboxReadiness();
    if (result.sandbox || result.ready || calls)
      throw new Error('Live credentials reached sandbox acceptance');
  } finally {
    globalThis.fetch = original;
    Deno.env.delete('BACHS_API_KEY');
    Deno.env.delete('BACHS_ACCOUNT_ID');
  }
});
