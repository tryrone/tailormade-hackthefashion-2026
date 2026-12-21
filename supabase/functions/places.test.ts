import { handler } from './places/index.ts';
const original = globalThis.fetch;
const response = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
Deno.env.set('SUPABASE_URL', 'http://127.0.0.1:54321');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
Deno.env.set('GOOGLE_PLACES_API_KEY', 'test-only-google-key');
Deno.env.set('GOOGLE_PLACES_ENABLED', 'true');
Deno.test(
  'Places proxy enforces Nigeria and Lagos bias and forwards the search session',
  async () => {
    let googleBody: Record<string, unknown> | undefined;
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/auth/v1/user'))
        return response({ id: 'qa-user', email_confirmed_at: new Date().toISOString() });
      if (url.includes('/rpc/claim_places_request')) return response(true);
      if (url === 'https://places.googleapis.com/v1/places:autocomplete') {
        googleBody = JSON.parse(String(init?.body));
        return response({ suggestions: [] });
      }
      throw new Error('Unexpected request');
    }) as typeof fetch;
    try {
      const result = await handler(
        new Request('https://example.test/functions/v1/places/v1/places:autocomplete', {
          method: 'POST',
          headers: { Authorization: 'Bearer test-only', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input: '14 QA Street',
            sessionToken: 'test-search-session',
            includedRegionCodes: ['us'],
          }),
        }),
      );
      if (result.status !== 200) throw new Error(`Expected 200, got ${result.status}`);
      if (
        JSON.stringify(googleBody) !==
        JSON.stringify({
          input: '14 QA Street',
          includedRegionCodes: ['ng'],
          locationBias: {
            circle: { center: { latitude: 6.5244, longitude: 3.3792 }, radius: 50000 },
          },
          languageCode: 'en',
          sessionToken: 'test-search-session',
        })
      )
        throw new Error('Unexpected search parameters');
      await result.json();
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test('Places rejects missing session before contacting Google', async () => {
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    throw new Error('Unexpected request');
  }) as typeof fetch;
  try {
    const result = await handler(
      new Request('https://example.test/functions/v1/places/v1/places:autocomplete', {
        method: 'POST',
      }),
    );
    if (result.status !== 401 || calls !== 0)
      throw new Error('Unauthenticated request reached upstream');
    await result.json();
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test(
  'Places details request captures the display name and address components with a bounded field mask',
  async () => {
    let googleUrl = '';
    globalThis.fetch = (async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/auth/v1/user'))
        return response({ id: 'qa-user', email_confirmed_at: new Date().toISOString() });
      if (url.includes('/rpc/claim_places_request')) return response(true);
      googleUrl = url;
      return response({
        id: 'qa-place',
        displayName: { text: 'QA Atelier' },
        addressComponents: [],
      });
    }) as typeof fetch;
    try {
      const result = await handler(
        new Request(
          'https://example.test/functions/v1/places/v1/places/qa-place?sessionToken=qa-session',
          { headers: { Authorization: 'Bearer test-only' } },
        ),
      );
      const url = new URL(googleUrl);
      if (
        result.status !== 200 ||
        url.searchParams.get('fields') !==
          'id,displayName,formattedAddress,location,addressComponents,attributions' ||
        url.searchParams.get('sessionToken') !== 'qa-session'
      )
        throw new Error('Missing place fields or session');
      if (result.headers.get('Cache-Control') !== 'private, no-store')
        throw new Error('Private data may be cached');
      const data = await result.json();
      if (data.displayName.text !== 'QA Atelier') throw new Error('Place name was dropped');
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'Places readiness requires explicit server activation and never contacts Google',
  async () => {
    let calls = 0;
    globalThis.fetch = (async (input) => {
      calls++;
      if (!String(input instanceof Request ? input.url : input).includes('/auth/v1/user'))
        throw new Error('Readiness called a paid service or rate limiter');
      return response({ id: 'qa-user', email_confirmed_at: new Date().toISOString() });
    }) as typeof fetch;
    try {
      for (const enabled of ['false', 'true']) {
        Deno.env.set('GOOGLE_PLACES_ENABLED', enabled);
        const result = await handler(
          new Request('https://example.test/functions/v1/places/v1/status', {
            headers: { Authorization: 'Bearer test-only' },
          }),
        );
        if (result.status !== 200 || (await result.json()).available !== (enabled === 'true'))
          throw new Error('Wrong readiness');
      }
      if (calls !== 2) throw new Error('Unexpected readiness requests');
    } finally {
      Deno.env.set('GOOGLE_PLACES_ENABLED', 'true');
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'Places disabled server blocks searches even if a client enables the feature',
  async () => {
    globalThis.fetch = (async (input) => {
      if (!String(input instanceof Request ? input.url : input).includes('/auth/v1/user'))
        throw new Error('Disabled integration reached upstream');
      return response({ id: 'qa-user', email_confirmed_at: new Date().toISOString() });
    }) as typeof fetch;
    Deno.env.set('GOOGLE_PLACES_ENABLED', 'false');
    try {
      const result = await handler(
        new Request('https://example.test/functions/v1/places/v1/places:autocomplete', {
          method: 'POST',
          headers: { Authorization: 'Bearer test-only' },
          body: JSON.stringify({ input: 'QA Street', sessionToken: 'qa-session' }),
        }),
      );
      if (result.status !== 503) throw new Error('Activation bypassed');
      await result.json();
    } finally {
      Deno.env.set('GOOGLE_PLACES_ENABLED', 'true');
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'Places rejects invalid session tokens, paths, whitespace and malformed JSON before upstream',
  async () => {
    globalThis.fetch = (async (input) => {
      if (!String(input instanceof Request ? input.url : input).includes('/auth/v1/user'))
        throw new Error('Invalid request reached upstream');
      return response({ id: 'qa-user', email_confirmed_at: new Date().toISOString() });
    }) as typeof fetch;
    try {
      for (const body of [
        '{',
        'null',
        JSON.stringify({ input: '   ', sessionToken: 'qa' }),
        JSON.stringify({ input: 'QA Street', sessionToken: '../invalid' }),
      ]) {
        const result = await handler(
          new Request('https://example.test/functions/v1/places/v1/places:autocomplete', {
            method: 'POST',
            headers: { Authorization: 'Bearer test-only' },
            body,
          }),
        );
        if (result.status !== 400) throw new Error('Invalid input not rejected');
        await result.json();
      }
      const result = await handler(
        new Request('https://example.test/functions/v1/places/v1/places/qa-place?sessionToken=', {
          headers: { Authorization: 'Bearer test-only' },
        }),
      );
      if (result.status !== 400) throw new Error('Missing session not rejected');
      await result.json();
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test('Places rate limits prevent Google requests', async () => {
  globalThis.fetch = (async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('/auth/v1/user'))
      return response({ id: 'qa-user', email_confirmed_at: new Date().toISOString() });
    if (url.includes('/rpc/claim_places_request')) return response(false);
    throw new Error('Rate limited request reached Google');
  }) as typeof fetch;
  try {
    const result = await handler(
      new Request('https://example.test/functions/v1/places/v1/places:autocomplete', {
        method: 'POST',
        headers: { Authorization: 'Bearer test-only' },
        body: JSON.stringify({ input: 'QA Street', sessionToken: 'qa' }),
      }),
    );
    if (result.status !== 429) throw new Error('Rate limit bypassed');
    await result.json();
  } finally {
    globalThis.fetch = original;
  }
});
