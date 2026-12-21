import { serviceAuthorized } from './_shared/serviceAuth.ts';
const assert = (v: unknown) => {
  if (!v) throw new Error('Assertion failed');
};
Deno.test('service authorization validates the project API role and fails closed', async () => {
  const settings = {
    SUPABASE_URL: 'https://supabase.test',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'internal',
  };
  const old = Object.fromEntries(Object.keys(settings).map((k) => [k, Deno.env.get(k)]));
  const previous = globalThis.fetch;
  let calls = 0,
    allowed = true;
  for (const [k, v] of Object.entries(settings)) Deno.env.set(k, v);
  globalThis.fetch = async (input, init) => {
    calls++;
    const req = input instanceof Request ? input : new Request(input, init);
    assert(req.url === 'https://supabase.test/rest/v1/rpc/media_service_authorized');
    assert(req.headers.get('Authorization') === 'Bearer supported-service');
    return allowed
      ? Response.json(true)
      : Response.json({ message: 'permission denied' }, { status: 403 });
  };
  const req = (token?: string) =>
    new Request('https://local.test/', { headers: token ? { Authorization: token } : {} });
  try {
    assert(!(await serviceAuthorized(req())));
    assert(!(await serviceAuthorized(req('Basic anything'))));
    assert(await serviceAuthorized(req('Bearer internal')));
    assert(calls === 0);
    assert(await serviceAuthorized(req('Bearer supported-service')));
    allowed = false;
    assert(!(await serviceAuthorized(req('Bearer supported-service'))));
    globalThis.fetch = async () => Response.json(false);
    assert(!(await serviceAuthorized(req('Bearer forged-role'))));
    globalThis.fetch = async () => {
      throw new Error('unavailable');
    };
    assert(!(await serviceAuthorized(req('Bearer unavailable'))));
  } finally {
    globalThis.fetch = previous;
    for (const [k, v] of Object.entries(old))
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
  }
});
