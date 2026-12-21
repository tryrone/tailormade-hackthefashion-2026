import { handler as worker } from './reference-preview-worker/index.ts';
import { handler as asset } from './reference-preview-asset/index.ts';
Deno.env.set('SUPABASE_URL', 'http://127.0.0.1:54321');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
Deno.env.set('SUPABASE_ANON_KEY', 'test-anon-key');
Deno.env.set('WORKER_SECRET', 'test-worker-secret');
const original = globalThis.fetch;
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
}
Deno.test(
  'preview worker rejects unauthenticated requests without network or provider access',
  async () => {
    let calls = 0;
    globalThis.fetch = (() => {
      calls++;
      throw new Error('Unexpected fetch');
    }) as typeof fetch;
    try {
      equal((await worker(new Request('https://example.test', { method: 'POST' }))).status, 401);
      equal(calls, 0);
      equal((await asset(new Request('https://example.test', { method: 'POST' }))).status, 401);
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'manual worker uses optimistic state transitions and never sends data to a provider',
  async () => {
    const calls: string[] = [];
    const heartbeats: Array<{ worker: string; attempt: string; status_code: number | null }> = [];
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      calls.push(url);
      if (url.endsWith('/rpc/worker_heartbeat')) {
        heartbeats.push(JSON.parse(String(init?.body)));
        return new Response('null', { headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/rpc/claim_reference_previews'))
        return new Response(
          JSON.stringify([{ id: 'job', revision: 2, snapshot: { private: 'never exported' } }]),
          { headers: { 'Content-Type': 'application/json' } },
        );
      if (url.includes('/reference_preview_jobs')) {
        equal(init?.method, 'PATCH');
        const body = JSON.parse(String(init?.body));
        equal(body.status, 'review');
        equal(body.revision, 3);
        if (!url.includes('status=eq.processing') || !url.includes('revision=eq.2'))
          throw new Error('Missing optimistic guards');
        return new Response('[]', { headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error(`Unexpected provider/network call: ${url}`);
    }) as typeof fetch;
    try {
      const response = await worker(
        new Request('https://example.test', {
          method: 'POST',
          headers: { Authorization: 'Bearer test-worker-secret' },
        }),
      );
      equal(response.status, 200);
      equal(await response.json(), { review: 0, provider_dispatch_enabled: false });
      equal(
        calls.map((url) => new URL(url).pathname),
        [
          '/rest/v1/rpc/worker_heartbeat',
          '/rest/v1/rpc/claim_reference_previews',
          '/rest/v1/reference_preview_jobs',
          '/rest/v1/rpc/worker_heartbeat',
        ],
      );
      const attempt = heartbeats[0].attempt;
      if (!attempt) throw new Error('Missing worker attempt ID');
      equal(heartbeats, [
        { worker: 'reference-preview-worker', attempt, status_code: null },
        { worker: 'reference-preview-worker', attempt, status_code: 200 },
      ]);
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'garment ingestion requires real administrator MFA before fetching a candidate',
  async () => {
    let calls = 0;
    globalThis.fetch = (async (input) => {
      calls++;
      if (!String(input).includes('/rpc/is_admin')) throw new Error('Unexpected candidate fetch');
      return new Response('false', { headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    try {
      equal(
        (
          await asset(
            new Request('https://example.test', {
              method: 'POST',
              headers: { Authorization: 'Bearer ordinary-customer' },
              body: '{}',
            }),
          )
        ).status,
        403,
      );
      equal(calls, 1);
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test(
  'valid self-contained candidate is independently validated and registered with its revision',
  async () => {
    const { fixtureGlb, testManifest, testPreview } =
      await import('../../tests/fixtures/referenceGarment.ts');
    const job = '00000000-0000-0000-0000-000000000030',
      order = '00000000-0000-0000-0000-000000000010',
      path = `${order}/${job}/00000000-0000-0000-0000-000000000040.glb`;
    let registered = false;
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.endsWith('/rpc/is_admin') || url.endsWith('/rpc/active_account'))
        return new Response('true', { headers: { 'Content-Type': 'application/json' } });
      if (url.includes('/reference_preview_jobs?'))
        return new Response(JSON.stringify({ id: job, order_id: order, snapshot: testPreview }), {
          headers: { 'Content-Type': 'application/json' },
        });
      if (url.includes('/storage/v1/object/'))
        return new Response(new Uint8Array(fixtureGlb()).buffer, {
          headers: { 'Content-Type': 'model/gltf-binary' },
        });
      if (url.endsWith('/rpc/register_reference_asset')) {
        const body = JSON.parse(String(init?.body));
        equal(body.expected_revision, 2);
        equal(body.path, path);
        if (!/^[a-f0-9]{64}$/.test(body.hash)) throw new Error('Missing integrity hash');
        registered = true;
        return new Response('null', { headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error(`Unexpected ${url}`);
    }) as typeof fetch;
    try {
      const result = await asset(
        new Request('https://example.test', {
          method: 'POST',
          headers: { Authorization: 'Bearer admin-aal2' },
          body: JSON.stringify({ job_id: job, path, revision: 2, manifest: testManifest }),
        }),
      );
      equal(result.status, 200);
      equal(registered, true);
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test('preview worker fails closed when worker secret is absent', async () => {
  Deno.env.delete('WORKER_SECRET');
  try {
    equal((await worker(new Request('https://example.test', { method: 'POST' }))).status, 401);
    equal(
      (
        await worker(
          new Request('https://example.test', {
            method: 'POST',
            headers: { Authorization: 'Bearer invalid' },
          }),
        )
      ).status,
      503,
    );
  } finally {
    Deno.env.set('WORKER_SECRET', 'test-worker-secret');
  }
});
