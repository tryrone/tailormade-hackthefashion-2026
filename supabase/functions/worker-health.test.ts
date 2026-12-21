import { observedWorker } from './_shared/workerHealth.ts';
const original = globalThis.fetch;
const equal = (actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
};
Deno.test(
  'worker heartbeats gate execution and report failures without storing provider details',
  async () => {
    Deno.env.set('WORKER_SECRET', 'test-worker');
    Deno.env.set('SUPABASE_URL', 'http://127.0.0.1:54321');
    Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-service');
    const statuses: unknown[] = [];
    let runs = 0;
    globalThis.fetch = (async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      statuses.push(body.status_code);
      return new Response('null', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const req = () =>
      new Request('https://example.test', {
        method: 'POST',
        headers: { Authorization: 'Bearer test-worker' },
      });
    try {
      const result = await observedWorker('automatic-image-worker', req(), async () => {
        runs++;
        throw new Error('private provider payload');
      });
      equal(result.status, 500);
      equal(statuses, [null, 500]);
      equal(runs, 1);
      globalThis.fetch = (async () => new Response('{}', { status: 500 })) as typeof fetch;
      const blocked = await observedWorker('automatic-image-worker', req(), async () => {
        runs++;
        return new Response('{}');
      });
      equal(blocked.status, 503);
      equal(runs, 1);
    } finally {
      globalThis.fetch = original;
    }
  },
);
