import { cors, service } from '../_shared/platform.ts';
const headers = { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
export async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        'Cache-Control': 'private, no-store',
      },
    });
  try {
    const db = service();
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    if (!token) return reply({ error: 'Sign in to search addresses.' }, 401);
    const {
      data: { user },
      error,
    } = await db.auth.getUser(token);
    if (error || !user?.email_confirmed_at)
      return reply({ error: 'Verified account required.' }, 401);
    const url = new URL(req.url);
    // Detail paths also contain /places/: strip the function prefix only once.
    const prefix = url.pathname.indexOf('/places/');
    const path = prefix >= 0 ? url.pathname.slice(prefix + '/places/'.length) : '';
    const key = Deno.env.get('GOOGLE_PLACES_API_KEY');
    // Explicit activation follows billing, quota, privacy and retention acceptance.
    // Checking readiness never contacts Google or consumes a billable search.
    const available = !!key && Deno.env.get('GOOGLE_PLACES_ENABLED') === 'true';
    if (req.method === 'GET' && path === 'v1/status') return reply({ available });
    if (!available)
      return reply({ error: 'Google Places search has not been enabled for this app yet.' }, 503);
    let target: string, body: string | undefined;
    if (req.method === 'POST' && path === 'v1/places:autocomplete') {
      let input;
      try {
        input = await req.json();
      } catch {
        return reply({ error: 'Invalid search.' }, 400);
      }
      if (
        !input ||
        typeof input.input !== 'string' ||
        input.input.trim().length < 3 ||
        input.input.length > 200
      )
        return reply({ error: 'Invalid search.' }, 400);
      if (
        typeof input.sessionToken !== 'string' ||
        !/^[A-Za-z0-9_-]{1,64}$/.test(input.sessionToken)
      )
        return reply({ error: 'Invalid search session.' }, 400);
      target = 'https://places.googleapis.com/v1/places:autocomplete';
      body = JSON.stringify({
        input: input.input.trim(),
        includedRegionCodes: ['ng'],
        // Explicit bias avoids ranking based on the Edge Function's outbound IP.
        locationBias: {
          circle: { center: { latitude: 6.5244, longitude: 3.3792 }, radius: 50000 },
        },
        languageCode: 'en',
        sessionToken: input.sessionToken,
      });
    } else if (req.method === 'GET' && /^v1\/places\/[A-Za-z0-9_-]{1,256}$/.test(path)) {
      const sessionToken = url.searchParams.get('sessionToken') || '';
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(sessionToken))
        return reply({ error: 'Invalid search session.' }, 400);
      // displayName is the human-readable place name, not Google's resource path (`name`).
      target = `https://places.googleapis.com/${path}?fields=id,displayName,formattedAddress,location,addressComponents,attributions&sessionToken=${encodeURIComponent(sessionToken)}`;
    } else return reply({ error: 'Unsupported operation.' }, 400);
    const { data: allowed, error: limitError } = await db.rpc('claim_places_request', {
      uid: user.id,
    });
    if (limitError || !allowed)
      return reply({ error: 'Too many searches. Please wait a minute.' }, 429);
    const result = await fetch(target, {
      method: req.method,
      body,
      headers: { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!result.ok)
      return reply(
        {
          error:
            'Address search is temporarily unavailable. Please try again or enter it manually.',
        },
        502,
      );
    return reply(await result.json());
  } catch {
    return reply({ error: 'Address search is unavailable. Please try again.' }, 500);
  }
}
if (import.meta.main) Deno.serve(handler);
