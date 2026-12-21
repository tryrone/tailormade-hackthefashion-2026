import { handler } from './media/index.ts';
const assert = (v: unknown) => {
  if (!v) throw new Error('Assertion failed');
};
Deno.test('media endpoint authenticates and authorizes before storage, offline', async () => {
  const settings = {
    SUPABASE_URL: 'https://supabase.test',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
    MEDIA_WRITE_PROVIDER: 's3',
    MEDIA_S3_ROLLOUT_READY: 'false',
  };
  const before = Object.fromEntries(Object.keys(settings).map((k) => [k, Deno.env.get(k)]));
  const fetchBefore = globalThis.fetch;
  for (const [k, v] of Object.entries(settings)) Deno.env.set(k, v);
  let active = true,
    authorized = false;
  const calls: string[] = [];
  const uid = '11111111-1111-4111-8111-111111111111';
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const url = new URL(req.url);
    calls.push(url.pathname);
    if (url.hostname !== 'supabase.test') throw new Error('External request blocked');
    let body: unknown;
    if (url.pathname === '/auth/v1/user') body = { id: uid, email_confirmed_at: '2026-01-01' };
    else if (url.pathname === '/rest/v1/rpc/active_account') body = active;
    else if (url.pathname === '/rest/v1/rpc/media_read_allowed') body = authorized;
    else if (url.pathname === '/rest/v1/rpc/media_upload_owner') body = null;
    else throw new Error('Unexpected storage request');
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  };
  const request = (body: unknown, auth = true) =>
    new Request('https://local.test/media', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: 'Bearer user' } : {}),
      },
      body: JSON.stringify(body),
    });
  try {
    assert((await handler(request({ action: 'capabilities' }, false))).status === 401);
    assert(calls.length === 0);
    let response = await handler(request({ action: 'capabilities' }));
    assert(response.status === 200);
    assert((await response.json()).write_provider === 'supabase');
    assert(response.headers.get('cache-control') === 'private, no-store');
    const identity = { bucket: 'order-images', path: `${uid}/${uid}.png` };
    response = await handler(request({ action: 'read', ...identity }));
    assert(response.status === 403);
    response = await handler(
      request({ action: 'upload', ...identity, base64: 'aA==', content_type: 'image/png' }),
    );
    assert(response.status === 503);
    Deno.env.set('MEDIA_S3_ROLLOUT_READY', 'true');
    response = await handler(
      request({ action: 'upload', ...identity, base64: 'aA==', content_type: 'image/png' }),
    );
    assert(response.status === 403);
    active = false;
    response = await handler(request({ action: 'capabilities' }));
    assert(response.status === 403);
    assert(calls.every((p) => p.startsWith('/auth/') || p.startsWith('/rest/v1/rpc/')));
  } finally {
    globalThis.fetch = fetchBefore;
    for (const [k, v] of Object.entries(before))
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
  }
});
