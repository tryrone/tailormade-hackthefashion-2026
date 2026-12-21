import { handler } from './media-maintenance/index.ts';
const assert = (value: unknown) => {
  if (!value) throw new Error('Assertion failed');
};
Deno.test(
  'maintenance stays privileged, bounded and destination-fixed without live requests',
  async () => {
    const settings = {
      MEDIA_MAINTENANCE_READY: 'true',
      MEDIA_MAINTENANCE_EXECUTION_APPROVED: 'false',
      SUPABASE_URL: 'https://supabase.test',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service',
      MEDIA_S3_BUCKET: 'private-staging',
      MEDIA_S3_PREFIX: 'tailormade',
    };
    const old = Object.fromEntries(Object.keys(settings).map((key) => [key, Deno.env.get(key)]));
    const original = globalThis.fetch;
    let calls = 0;
    let stored: any = {
      manifest: {
        format: 'tailormade-media-migration-v1',
        entries: [],
        totalBytes: 0,
        preserveOriginals: true,
      },
      expires_at: '2099-01-01',
    };
    for (const [key, value] of Object.entries(settings)) Deno.env.set(key, value);
    globalThis.fetch = async (input, init) => {
      calls++;
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);
      if (url.hostname !== 'supabase.test') throw new Error('External call forbidden');
      if (url.pathname === '/rest/v1/rpc/media_maintenance_inventory')
        return Response.json([
          {
            logical_bucket: 'order-images',
            logical_path: 'x',
            owner_id: null,
            pending_intent: false,
            legacy_source: {},
            provider: 'supabase',
          },
          {
            logical_bucket: 'style-references',
            logical_path: 'customer/reference.png',
            owner_id: 'customer',
            pending_intent: false,
            legacy_source: {},
            provider: 'supabase',
          },
        ]);
      if (url.pathname === '/rest/v1/media_migration_batches' && req.method === 'GET')
        return Response.json(stored);
      if (url.pathname === '/rest/v1/media_migration_batches')
        return Response.json({
          id: '11111111-1111-4111-8111-111111111111',
          expires_at: '2099-01-01',
        });
      throw new Error('Unexpected request');
    };
    const request = (body: unknown, auth = true) =>
      new Request('https://local.test/maintenance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(auth ? { Authorization: 'Bearer test-service' } : {}),
        },
        body: JSON.stringify(body),
      });
    try {
      assert((await handler(request({ action: 'plan' }, false))).status === 401);
      assert(calls === 0);
      assert((await handler(request({ action: 'plan', bucket: 'attacker' }))).status === 400);
      assert(calls === 0);
      assert(
        (
          await handler(
            request({ action: 'execute', batch_id: '11111111-1111-4111-8111-111111111111' }),
          )
        ).status === 503,
      );
      assert(calls === 0);
      const response = await handler(request({ action: 'plan' }));
      assert(response.status === 200);
      const body = await response.json();
      assert(body.count === 0);
      assert(body.excluded[0].reason === 'unattributed_owner');
      assert(body.excluded[1].reason === 'supabase_only_bucket');
      assert(!JSON.stringify(body).includes('test-service'));
      assert(response.headers.get('cache-control') === 'private, no-store');
      Deno.env.set('MEDIA_MAINTENANCE_EXECUTION_APPROVED', 'true');
      assert(
        (
          await handler(
            request({ action: 'execute', batch_id: '11111111-1111-4111-8111-111111111111' }),
          )
        ).status === 200,
      );
      stored.manifest.totalBytes = 20 * 1024 * 1024 + 1;
      assert(
        (
          await handler(
            request({ action: 'execute', batch_id: '11111111-1111-4111-8111-111111111111' }),
          )
        ).status === 409,
      );
      stored.manifest.totalBytes = 0;
      stored.manifest.entries = [{}, {}, {}];
      assert(
        (
          await handler(
            request({ action: 'execute', batch_id: '11111111-1111-4111-8111-111111111111' }),
          )
        ).status === 409,
      );
      stored.manifest.entries = [];
      stored = {
        ...stored,
        manifest: {
          ...stored.manifest,
          entries: [
            {
              logicalBucket: 'order-images',
              logicalPath: 'x',
              target: { bucket: 'other-bucket', key: 'tailormade/order-images/x' },
            },
          ],
        },
      };
      assert(
        (
          await handler(
            request({ action: 'execute', batch_id: '11111111-1111-4111-8111-111111111111' }),
          )
        ).status === 409,
      );
      stored.expires_at = '2000-01-01';
      assert(
        (
          await handler(
            request({ action: 'execute', batch_id: '11111111-1111-4111-8111-111111111111' }),
          )
        ).status === 409,
      );
      Deno.env.set('MEDIA_MAINTENANCE_READY', 'false');
      assert((await handler(request({ action: 'plan' }))).status === 503);
    } finally {
      globalThis.fetch = original;
      for (const [key, value] of Object.entries(old)) {
        if (value === undefined) Deno.env.delete(key);
        else Deno.env.set(key, value);
      }
    }
  },
);
