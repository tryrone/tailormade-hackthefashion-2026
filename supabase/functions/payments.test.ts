import { handler as deletion } from './deletion-worker/index.ts';
import {
  decimalToKobo,
  koboToDecimal,
  providers,
  settleAttempt,
  validateCheckoutURL,
  type Attempt,
} from './_shared/payments.ts';
import { handler as bachs } from './bachs-webhook/index.ts';
const equal = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`Expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const reject = async (fn: () => unknown) => {
  try {
    await fn();
  } catch {
    return;
  }
  throw new Error('Expected rejection');
};
const original = globalThis.fetch;
const reply = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
const p: Attempt = {
  reference: 'tm_test',
  provider: 'bachs',
  provider_account: 'org_test',
  order_id: 'order',
  amount: 420001,
  amount_kobo: 420001,
  email: 'test@example.test',
  checkout_id: 'session',
  checkout_url: 'https://checkout.bachs.io/test',
  session_expires_at: null,
  created_at: new Date().toISOString(),
  reservation_expires_at: new Date().toISOString(),
};
Deno.env.set('BACHS_API_KEY', 'sk_sandbox_test');
Deno.env.set('BACHS_ACCOUNT_ID', 'org_test');
Deno.env.set('BACHS_WEBHOOK_SECRET', 'test-bachs-secret');
Deno.env.set('PAYMENT_CALLBACK_URL', 'https://example.test/payment-return.html');
Deno.env.set('SUPABASE_URL', 'http://127.0.0.1:54321');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
Deno.test('money boundaries preserve kobo and reject fractional/unsafe inputs', async () => {
  equal(koboToDecimal(420001), '4200.01');
  equal(decimalToKobo('4200.01'), 420001);
  equal(koboToDecimal(0), '0.00');
  for (const value of ['4.001', 'NaN', '-1', '1e3', '9007199254740992'])
    await reject(() => decimalToKobo(value));
  await reject(() => koboToDecimal(1.1));
});
Deno.test(
  'Bachs checkout uses approved exact amount, account methods and stable idempotency',
  async () => {
    let written: any;
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      if (url.endsWith('/accounts/me'))
        return reply({
          id: 'org_test',
          is_active: true,
          balance_currencies: ['NGN'],
          fee_handling: 'account_pays_fee',
          enabled_payment_methods: {
            NGN_CARD: { enabled: true },
            NGN_BANK_TRANSFER: { enabled: true },
          },
        });
      written = { body: JSON.parse(String(init?.body)), headers: init?.headers };
      return reply({
        checkout_id: 'session',
        checkout_url: 'https://sandbox-checkout.bachs.io/test',
        expires_at: '2030-01-01',
      });
    }) as typeof fetch;
    try {
      await providers.bachs.create(p);
      equal(written.body.pricing.amount, '4200.01');
      equal(written.headers['Idempotency-Key'], 'tm_test');
      equal(written.body.reference, 'tm_test');
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'independent verification rejects wrong amount, reference and account without settlement',
  async () => {
    for (const variation of ['amount', 'reference', 'account']) {
      let settlements = 0;
      globalThis.fetch = (async (input) => {
        const url = String(input);
        if (url.endsWith('/rpc/worker_heartbeat')) return reply(null);
        if (url.endsWith('/accounts/me'))
          return reply({ id: variation === 'account' ? 'other' : 'org_test' });
        if (url.includes('/checkout-sessions/'))
          return reply({
            reference: 'tm_test',
            status: 'completed',
            charge: { payment_id: 'charge' },
          });
        if (url.includes('/payments/'))
          return reply({
            payment_id: 'charge',
            checkout_id: 'session',
            reference: variation === 'reference' ? 'wrong' : 'tm_test',
            status: 'succeeded',
            amount_paid: variation === 'amount' ? '0.01' : '4200.01',
            currency: 'NGN',
          });
        settlements++;
        return reply(null);
      }) as typeof fetch;
      try {
        await reject(() => settleAttempt(p));
        equal(settlements, 0);
      } finally {
        globalThis.fetch = original;
      }
    }
  },
);
Deno.test('Bachs webhook rejects stale and forged signatures without provider access', async () => {
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.resolve(reply({}));
  }) as typeof fetch;
  try {
    for (const timestamp of ['1', String(Math.floor(Date.now() / 1000))])
      equal(
        (
          await bachs(
            new Request('https://example.test', {
              method: 'POST',
              headers: { 'X-Bachs-Signature-V2': `t=${timestamp},v1=${'a'.repeat(64)}` },
              body: '{}',
            }),
          )
        ).status,
        401,
      );
    equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});
Deno.test(
  'terminal unpaid session is distinct from a completed session awaiting payment',
  async () => {
    for (const status of ['expired', 'completed']) {
      globalThis.fetch = (async (input) =>
        reply(
          String(input).endsWith('/accounts/me')
            ? { id: 'org_test' }
            : { reference: 'tm_test', status },
        )) as typeof fetch;
      try {
        const result = await providers.bachs.inspect(p);
        equal(result.paid, false);
        equal(result.terminal, status === 'expired');
      } finally {
        globalThis.fetch = original;
      }
    }
  },
);

Deno.test(
  'Bachs valid timestamped raw-body signature independently verifies and deduplicates event identity',
  async () => {
    const raw = JSON.stringify({
      id: 'evt_test',
      type: 'collection.succeeded',
      organization_id: 'org_test',
      data: { checkout_id: 'session', charge_id: 'charge' },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('test-bachs-secret'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature = Array.from(
      new Uint8Array(
        await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${raw}`)),
      ),
      (n) => n.toString(16).padStart(2, '0'),
    ).join('');
    let settlement: any;
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      if (url.includes('/rest/v1/payments?')) return reply(p);
      if (url.endsWith('/accounts/me')) return reply({ id: 'org_test' });
      if (url.includes('/checkout-sessions/'))
        return reply({
          reference: 'tm_test',
          status: 'completed',
          charge: { payment_id: 'charge' },
        });
      if (url.includes('/v1/payments/'))
        return reply({
          reference: 'tm_test',
          payment_id: 'charge',
          checkout_id: 'session',
          status: 'succeeded',
          amount_paid: '4200.01',
          currency: 'NGN',
        });
      if (url.endsWith('/rpc/settle_provider_payment')) {
        settlement = JSON.parse(String(init?.body));
        return reply(null);
      }
      throw new Error('Unexpected fetch');
    }) as typeof fetch;
    try {
      equal(
        (
          await bachs(
            new Request('https://example.test', {
              method: 'POST',
              headers: {
                'X-Bachs-Signature-V2': `t=${timestamp},v1=${'a'.repeat(64)},v1=${signature}`,
              },
              body: raw,
            }),
          )
        ).status,
        200,
      );
      equal(settlement.event_id, 'evt_test');
      equal(settlement.verified_amount, 420001);
      equal(settlement.expected_account, 'org_test');
    } finally {
      globalThis.fetch = original;
    }
  },
);
Deno.test(
  'deletion verifies missing storage and identity before completing; remaining files block completion',
  async () => {
    Deno.env.set('WORKER_SECRET', 'worker-secret');
    for (const scenario of [
      { status: 400, code: 'NoSuchKey', complete: true },
      { status: 404, code: 'NoSuchKey', complete: true },
      { status: 404, code: undefined, complete: true },
      { status: 200, code: undefined, complete: false },
      { status: 403, code: 'AccessDenied', complete: false },
      { status: 404, code: 'NoSuchBucket', complete: false },
      { status: 503, code: 'InternalError', complete: false },
    ]) {
      let complete = false,
        retry = false;
      globalThis.fetch = (async (input, init) => {
        const url = String(input);
        if (url.endsWith('/rpc/worker_heartbeat')) return reply(null);
        if (url.endsWith('/rpc/claim_deletion_jobs'))
          return reply([
            {
              id: 'job',
              user_id: '00000000-0000-4000-8000-000000000001',
              storage_paths: ['order/image.jpg'],
              attempts: 1,
            },
          ]);
        if (url.endsWith('/rpc/deletion_preview_asset_paths')) return reply([]);
        if (url.endsWith('/rpc/deletion_style_reference_paths')) return reply([]);
        if (url.endsWith('/rpc/deletion_automatic_image_paths')) return reply([]);
        if (url.includes('/storage/v1/object/')) {
          if (init?.method === 'HEAD' || url.includes('/storage/v1/object/info/'))
            return new Response(
              JSON.stringify(
                scenario.status === 200
                  ? { id: 'present-object' }
                  : {
                      code: scenario.code,
                      statusCode: scenario.code === 'NoSuchKey' ? '404' : String(scenario.status),
                      message: 'Synthetic storage response',
                    },
              ),
              { status: scenario.status, headers: { 'Content-Type': 'application/json' } },
            );
          return reply([]);
        }
        if (url.includes('/auth/v1/admin/users/00000000-0000-4000-8000-000000000001'))
          return init?.method === 'DELETE'
            ? reply({ user: null })
            : new Response(JSON.stringify({ code: 'user_not_found', msg: 'User not found' }), {
                status: 404,
                headers: {
                  'Content-Type': 'application/json',
                  'X-Supabase-Api-Version': '2024-01-01',
                },
              });
        if (url.endsWith('/rpc/complete_deletion_data')) {
          complete = true;
          return reply(null);
        }
        if (url.includes('/rest/v1/deletion_jobs?')) {
          if (String(init?.body).includes('pending')) retry = true;
          return reply(null);
        }
        throw new Error(`Unexpected ${url}`);
      }) as typeof fetch;
      try {
        const result = await deletion(
          new Request('https://example.test', {
            method: 'POST',
            headers: { Authorization: 'Bearer worker-secret' },
          }),
        );
        equal(await result.json(), { completed: scenario.complete ? 1 : 0 });
        equal(complete, scenario.complete);
        equal(retry, !scenario.complete);
      } finally {
        globalThis.fetch = original;
      }
    }
  },
);

Deno.test(
  'Korapay fallback verifies the original reference and preserves checkout response contract',
  async () => {
    Deno.env.set('KORAPAY_SECRET_KEY', 'sk_test_kora');
    Deno.env.set('KORAPAY_ACCOUNT_ID', 'kora_account');
    const attempt = {
      ...p,
      provider: 'korapay' as const,
      provider_account: 'kora_account',
      checkout_id: null,
    };
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      if (url.endsWith('/charges/initialize')) {
        const body = JSON.parse(String(init?.body));
        equal(body.amount, 4200.01);
        equal(body.reference, p.reference);
        equal(body.merchant_bears_cost, true);
        return reply({
          status: true,
          data: { reference: p.reference, checkout_url: 'https://checkout.korapay.com/test' },
        });
      }
      if (url.endsWith('/charges/tm_test'))
        return reply({
          status: true,
          data: { reference: 'wrong', status: 'success', amount: '4200.01', currency: 'NGN' },
        });
      throw new Error('Unexpected provider request');
    }) as typeof fetch;
    try {
      equal((await providers.korapay.create(attempt)).checkout_id, 'tm_test');
      await reject(() => providers.korapay.inspect(attempt));
    } finally {
      globalThis.fetch = original;
    }
  },
);

Deno.test('checkout hosts match the Bachs key environment and reject impostors', async () => {
  Deno.env.set('BACHS_API_KEY', 'sk_sandbox_test');
  equal(
    validateCheckoutURL('https://sandbox-checkout.bachs.io/c/test', 'bachs'),
    'https://sandbox-checkout.bachs.io/c/test',
  );
  for (const url of [
    'https://checkout.bachs.io/c/test',
    'http://sandbox-checkout.bachs.io/c/test',
    'https://sandbox-checkout.bachs.io.evil.test/c/test',
    'https://user@sandbox-checkout.bachs.io/c/test',
    'https://sandbox-checkout.bachs.io:8443/c/test',
  ])
    await reject(() => validateCheckoutURL(url, 'bachs'));
  try {
    Deno.env.set('BACHS_API_KEY', 'sk_live_test');
    equal(
      validateCheckoutURL('https://checkout.bachs.io/c/test', 'bachs'),
      'https://checkout.bachs.io/c/test',
    );
    await reject(() => validateCheckoutURL('https://sandbox-checkout.bachs.io/c/test', 'bachs'));
  } finally {
    Deno.env.set('BACHS_API_KEY', 'sk_sandbox_test');
  }
});

Deno.test(
  'generated-image cleanup blocks identity deletion while leases or objects remain',
  async () => {
    Deno.env.set('WORKER_SECRET', 'worker-secret');
    for (const mode of ['clear', 'draining', 'remaining']) {
      let enumerations = 0,
        identityDeleted = false,
        complete = false;
      globalThis.fetch = (async (input, init) => {
        const url = String(input);
        if (url.endsWith('/rpc/worker_heartbeat')) return reply(null);
        if (url.endsWith('/rpc/claim_deletion_jobs'))
          return reply([
            {
              id: 'synthetic-job',
              user_id: '00000000-0000-4000-8000-000000000001',
              storage_paths: [],
              storage_removed: true,
              attempts: 1,
            },
          ]);
        if (url.endsWith('/rpc/deletion_preview_asset_paths')) return reply([]);
        if (url.endsWith('/rpc/deletion_style_reference_paths')) return reply([]);
        if (url.endsWith('/rpc/deletion_automatic_image_paths')) {
          if (mode === 'draining')
            return new Response(JSON.stringify({ message: 'lease draining' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            });
          enumerations++;
          return reply(
            mode === 'remaining' || enumerations === 1
              ? ['00000000-0000-4000-8000-000000000001/synthetic/result.png']
              : [],
          );
        }
        if (url.includes('/storage/v1/object/automatic-images')) return reply([]);
        if (url.includes('/auth/v1/admin/users/')) {
          if (init?.method === 'DELETE') {
            identityDeleted = true;
            return reply({});
          }
          // The SDK reads the current user before DELETE, then the worker verifies absence.
          if (!identityDeleted)
            return reply({
              user: {
                id: '00000000-0000-4000-8000-000000000001',
                aud: 'authenticated',
                app_metadata: {},
                user_metadata: {},
                created_at: '2026-01-01T00:00:00Z',
              },
            });
          return new Response(JSON.stringify({ code: 'user_not_found', msg: 'User not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01' },
          });
        }
        if (url.endsWith('/rpc/complete_deletion_data')) {
          complete = true;
          return reply(null);
        }
        if (url.includes('/rest/v1/deletion_jobs?')) return reply(null);
        throw new Error('Unexpected synthetic cleanup request');
      }) as typeof fetch;
      try {
        const response = await deletion(
          new Request('https://example.test', {
            method: 'POST',
            headers: { Authorization: 'Bearer worker-secret' },
          }),
        );
        equal(await response.json(), { completed: mode === 'clear' ? 1 : 0 });
        equal(identityDeleted, mode === 'clear');
        equal(complete, mode === 'clear');
      } finally {
        globalThis.fetch = original;
      }
    }
  },
);
