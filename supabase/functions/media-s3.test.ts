import { s3Media } from './_shared/s3Media.ts';
import { mediaStore } from './_shared/mediaStore.ts';
const assert = (v: unknown) => {
  if (!v) throw new Error('Assertion failed');
};
const rejects = async (fn: () => Promise<unknown>) => {
  let failed = false;
  try {
    await fn();
  } catch {
    failed = true;
  }
  assert(failed);
};
Deno.test(
  'private S3 immutable verification and rollout controls, mocked network only',
  async () => {
    const settings = {
      MEDIA_WRITE_PROVIDER: 's3',
      MEDIA_S3_ROLLOUT_READY: 'true',
      MEDIA_S3_BUCKET: 'test-media-bucket',
      MEDIA_S3_REGION: 'eu-west-1',
      MEDIA_AWS_ACCESS_KEY_ID: 'dummy',
      MEDIA_AWS_SECRET_ACCESS_KEY: 'dummy',
    };
    const original = Object.fromEntries(Object.keys(settings).map((k) => [k, Deno.env.get(k)]));
    const fetchBefore = globalThis.fetch;
    for (const [k, v] of Object.entries(settings)) Deno.env.set(k, v);
    try {
      const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      let puts = 0,
        gets = 0;
      globalThis.fetch = async (input, init) => {
        const r = input instanceof Request ? input : new Request(input, init);
        assert(r.redirect === 'error');
        assert(r.signal);
        if (r.method === 'PUT') {
          puts++;
          assert(new URL(r.url).searchParams.get('X-Amz-Expires') === '30');
          assert(r.headers.get('if-none-match') === '*');
          throw new Error('lost response after commit');
        }
        gets++;
        return new Response(bytes, {
          headers: { 'content-type': 'image/png', 'x-amz-version-id': 'immutable-v1' },
        });
      };
      const storage = s3Media();
      const result = await storage.putVerified(
        'tailormade/order-images/object.png',
        bytes,
        'image/png',
        new Date(Date.now() + 30000).toISOString(),
      );
      assert(
        puts === 1 &&
          gets === 1 &&
          result.versionId === 'immutable-v1' &&
          result.sha256.length === 64,
      );
      const oldPuts = puts;
      await rejects(() =>
        storage.putVerified('key', bytes, 'image/png', new Date(Date.now() - 1000).toISOString()),
      );
      assert(puts === oldPuts);
      Deno.env.set('MEDIA_S3_ROLLOUT_READY', 'false');
      await rejects(() =>
        storage.putVerified('key', bytes, 'image/png', new Date(Date.now() + 30000).toISOString()),
      );
      const signed = new URL(await storage.signedRead('key', 60, 'immutable-v1'));
      assert(signed.searchParams.get('versionId') === 'immutable-v1');
      assert(signed.searchParams.get('response-cache-control') === 'private, no-store');
      await rejects(() => storage.signedRead('key', 301, 'immutable-v1'));
      await rejects(() => storage.signedRead('key', 60));
      globalThis.fetch = async () =>
        new Response(new Uint8Array(100), {
          headers: { 'content-length': '100', 'x-amz-version-id': 'immutable-v1' },
        });
      await rejects(() => storage.download('key', 8, 'immutable-v1'));
      globalThis.fetch = async () =>
        new Response(bytes, {
          headers: { 'content-type': 'image/png', 'x-amz-version-id': 'different-version' },
        });
      await rejects(() => storage.download('key', 8, 'immutable-v1'));
      Deno.env.set('MEDIA_S3_ROLLOUT_READY', 'true');
      globalThis.fetch = async () =>
        new Response(bytes, { headers: { 'content-type': 'image/png' } });
      await rejects(() =>
        storage.putVerified('key', bytes, 'image/png', new Date(Date.now() + 30000).toISOString()),
      );
      // No S3 request may precede durable intent registration.
      let called = false;
      globalThis.fetch = async () => {
        called = true;
        throw new Error('must not be called');
      };
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: null, error: null }),
      };
      const db: any = {
        storage: { from: () => ({}) },
        from: () => query,
        rpc: async () => ({ error: new Error('DB down') }),
      };
      const uid = '11111111-1111-4111-8111-111111111111';
      const upload = await mediaStore(db, 'order-images', uid).upload(`${uid}/${uid}.png`, bytes, {
        contentType: 'image/png',
      });
      assert(!!upload.error && !called);
    } finally {
      globalThis.fetch = fetchBefore;
      for (const [k, v] of Object.entries(original))
        if (v === undefined) Deno.env.delete(k);
        else Deno.env.set(k, v);
    }
  },
);
Deno.test(
  'maintenance writes are separately gated and never activate normal S3 uploads',
  async () => {
    const settings = {
      MEDIA_WRITE_PROVIDER: 'supabase',
      MEDIA_S3_ROLLOUT_READY: 'false',
      MEDIA_MAINTENANCE_READY: 'true',
      MEDIA_MAINTENANCE_EXECUTION_APPROVED: 'true',
      MEDIA_MAINTENANCE_S3_WRITE_READY: 'true',
      MEDIA_S3_BUCKET: 'test-media-bucket',
      MEDIA_S3_REGION: 'eu-west-1',
      MEDIA_AWS_ACCESS_KEY_ID: 'dummy',
      MEDIA_AWS_SECRET_ACCESS_KEY: 'dummy',
    };
    const previous = Object.fromEntries(Object.keys(settings).map((k) => [k, Deno.env.get(k)]));
    const oldFetch = globalThis.fetch;
    for (const [k, v] of Object.entries(settings)) Deno.env.set(k, v);
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    let puts = 0;
    globalThis.fetch = async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      assert(new URL(req.url).hostname === 'test-media-bucket.s3.eu-west-1.amazonaws.com');
      if (req.method === 'PUT') {
        puts++;
        assert(req.headers.get('if-none-match') === '*');
        return new Response(null, { headers: { 'x-amz-version-id': 'copy-version' } });
      }
      return new Response(bytes, {
        headers: { 'content-type': 'image/png', 'x-amz-version-id': 'copy-version' },
      });
    };
    const deadline = () => new Date(Date.now() + 30000).toISOString();
    try {
      const runtime = s3Media(),
        maintenance = s3Media('maintenance');
      await rejects(() => runtime.putVerified('fixed/key.png', bytes, 'image/png', deadline()));
      assert(puts === 0);
      const result = await maintenance.putVerified('fixed/key.png', bytes, 'image/png', deadline());
      assert(puts === 1 && result.versionId === 'copy-version');
      for (const gate of [
        'MEDIA_MAINTENANCE_READY',
        'MEDIA_MAINTENANCE_EXECUTION_APPROVED',
        'MEDIA_MAINTENANCE_S3_WRITE_READY',
      ]) {
        Deno.env.set(gate, 'false');
        await rejects(() =>
          maintenance.putVerified('fixed/key.png', bytes, 'image/png', deadline()),
        );
        assert(puts === 1);
        Deno.env.set(gate, 'true');
      }
      Deno.env.set('MEDIA_WRITE_PROVIDER', 's3');
      Deno.env.set('MEDIA_S3_ROLLOUT_READY', 'true');
      Deno.env.set('MEDIA_MAINTENANCE_S3_WRITE_READY', 'false');
      await rejects(() => maintenance.putVerified('fixed/key.png', bytes, 'image/png', deadline()));
      assert(puts === 1);
    } finally {
      globalThis.fetch = oldFetch;
      for (const [k, v] of Object.entries(previous))
        if (v === undefined) Deno.env.delete(k);
        else Deno.env.set(k, v);
    }
  },
);
