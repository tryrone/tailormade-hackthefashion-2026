import { handler as webhook } from './paystack-webhook/index.ts';
import { handler as checkout } from './checkout/index.ts';
import { handler as worker } from './notification-worker/index.ts';
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
}
const originalFetch = globalThis.fetch;
Deno.env.set('PAYSTACK_SECRET_KEY', 'sk_test_test_only_secret');
Deno.env.set('SUPABASE_URL', 'http://127.0.0.1:54321');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
Deno.env.set('PAYSTACK_CALLBACK_URL', 'https://example.test/payment-return.html');
Deno.env.set('BACHS_ACCOUNT_ID', 'org_test');
Deno.env.set('BACHS_API_KEY', 'sk_sandbox_test');
Deno.env.set('BACHS_WEBHOOK_SECRET', 'test-bachs-secret');
Deno.env.set('PAYMENT_CALLBACK_URL', 'https://example.test/payment-return.html');
Deno.env.set('WORKER_SECRET', 'test-worker-secret');
async function signed(body: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode('sk_test_test_only_secret'),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign'],
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('');
}
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
Deno.test('webhook rejects missing or forged signatures before network access', async () => {
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.resolve(response({}));
  }) as typeof fetch;
  try {
    for (const signature of ['', 'a'.repeat(128)])
      equal(
        (
          await webhook(
            new Request('https://example.test', {
              method: 'POST',
              headers: { 'x-paystack-signature': signature },
              body: '{}',
            }),
          )
        ).status,
        401,
      );
    equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test(
  'valid webhook independently verifies reference and settles verified fields',
  async () => {
    const calls: { url: string; body: unknown }[] = [];
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/rpc/worker_heartbeat')) return response(null);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (url.includes('/transaction/verify/'))
        return response({
          status: true,
          data: {
            status: 'success',
            reference: 'tm_test',
            amount: 3450000,
            currency: 'NGN',
            fees: 15000,
          },
        });
      if (url.endsWith('/rpc/settle_payment')) return response(null);
      throw new Error(`Unexpected request ${url}`);
    }) as typeof fetch;
    try {
      const raw = JSON.stringify({
        event: 'charge.success',
        data: { reference: 'tm_test', amount: 1 },
      });
      const result = await webhook(
        new Request('https://example.test', {
          method: 'POST',
          headers: { 'x-paystack-signature': await signed(raw) },
          body: raw,
        }),
      );
      equal(result.status, 200);
      equal(calls[1].body, {
        ref: 'tm_test',
        verified_amount: 3450000,
        verified_currency: 'NGN',
        verified_fees: 15000,
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);
Deno.test('provider verification failure cannot settle payment', async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return response({ status: true, data: { status: 'failed', reference: 'tm_test' } });
  }) as typeof fetch;
  try {
    const raw = JSON.stringify({ event: 'charge.success', data: { reference: 'tm_test' } });
    equal(
      (
        await webhook(
          new Request('https://example.test', {
            method: 'POST',
            headers: { 'x-paystack-signature': await signed(raw) },
            body: raw,
          }),
        )
      ).status,
      409,
    );
    equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test('a mismatched verified reference is never settled', async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return response({ status: true, data: { status: 'success', reference: 'wrong' } });
  }) as typeof fetch;
  try {
    const raw = JSON.stringify({ event: 'charge.success', data: { reference: 'tm_test' } });
    equal(
      (
        await webhook(
          new Request('https://example.test', {
            method: 'POST',
            headers: { 'x-paystack-signature': await signed(raw) },
            body: raw,
          }),
        )
      ).status,
      409,
    );
    equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test('checkout requires a verified authenticated account', async () => {
  equal(
    (await checkout(new Request('https://example.test', { method: 'POST', body: '{}' }))).status,
    401,
  );
  globalThis.fetch = (async () =>
    response({ id: 'customer', email_confirmed_at: null })) as typeof fetch;
  try {
    equal(
      (
        await checkout(
          new Request('https://example.test', {
            method: 'POST',
            headers: { Authorization: 'Bearer token' },
            body: '{}',
          }),
        )
      ).status,
      401,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test('checkout does not call the provider when launch gates reject payment', async () => {
  let providerCalls = 0;
  globalThis.fetch = (async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('api.bachs')) providerCalls++;
    if (url.endsWith('/auth/v1/user'))
      return response({
        id: '00000000-0000-0000-0000-000000000001',
        email_confirmed_at: '2026-10-20',
      });
    return response({ message: 'Pilot gates incomplete', code: 'P0001' }, 400);
  }) as typeof fetch;
  try {
    equal(
      (
        await checkout(
          new Request('https://example.test', {
            method: 'POST',
            headers: { Authorization: 'Bearer token' },
            body: JSON.stringify({ order_id: '00000000-0000-0000-0000-000000000010' }),
          }),
        )
      ).status,
      409,
    );
    equal(providerCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test('notification worker rejects callers without its secret', async () => {
  equal((await worker(new Request('https://example.test', { method: 'POST' }))).status, 401);
});
Deno.test('endpoints reject unexpected HTTP methods', async () => {
  for (const handler of [webhook, checkout, worker])
    equal((await handler(new Request('https://example.test'))).status, 405);
});
Deno.test('queued push is cancelled when a device token belongs to another account', async () => {
  let pushes = 0;
  const updates: unknown[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = String(input instanceof Request ? input.url : input),
      method = init?.method ?? 'GET';
    if (url.includes('/rpc/worker_heartbeat')) return response(null);
    if (url.includes('exp.host')) {
      pushes++;
      return response({ data: { status: 'ok' } });
    }
    if (url.includes('/rpc/expire_reservations')) return response(0);
    if (url.includes('/rpc/queue_reminders')) return response(0);
    if (url.includes('/rpc/maker_alert_allowed')) return response(true);
    if (url.includes('expo_ticket_id=not.is.null')) return response([]);
    if (url.includes('/push_outbox') && method === 'GET')
      return response([
        {
          id: 'job',
          token: 'ExpoPushToken[test]',
          attempts: 0,
          notifications: { user_id: 'original-user', order_id: 'order', body: 'Order update' },
        },
      ]);
    if (url.includes('/push_outbox') && method === 'PATCH') {
      const body = JSON.parse(String(init?.body));
      updates.push(body);
      return response(body.status === 'sending' ? [{ id: 'job' }] : []);
    }
    if (url.includes('/push_tokens')) return response([]);
    if (url.includes('/profiles')) return response([{ reminders: true }]);
    throw new Error(`Unexpected request ${url}`);
  }) as typeof fetch;
  try {
    equal(
      (
        await worker(
          new Request('https://example.test', {
            method: 'POST',
            headers: { Authorization: 'Bearer test-worker-secret' },
          }),
        )
      ).status,
      200,
    );
    equal(pushes, 0);
    equal(
      updates.some((v: any) => v.status === 'cancelled'),
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test('push provider failure retries notification without touching order state', async () => {
  const urls: string[] = [],
    updates: any[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = String(input instanceof Request ? input.url : input),
      method = init?.method ?? 'GET';
    if (url.includes('/rpc/worker_heartbeat')) return response(null);
    urls.push(url);
    if (url.includes('exp.host'))
      return response({ data: { status: 'error', details: { error: 'TemporaryFailure' } } });
    if (url.includes('/rpc/expire_reservations')) return response(0);
    if (url.includes('/rpc/queue_reminders')) return response(0);
    if (url.includes('/rpc/maker_alert_allowed')) return response(true);
    if (url.includes('expo_ticket_id=not.is.null')) return response([]);
    if (url.includes('/push_outbox') && method === 'GET')
      return response([
        {
          id: 'job',
          token: 'ExpoPushToken[test]',
          attempts: 0,
          notifications: { user_id: 'owner', order_id: 'order', body: 'Order update' },
        },
      ]);
    if (url.includes('/push_outbox') && method === 'PATCH') {
      const body = JSON.parse(String(init?.body));
      updates.push(body);
      return response(body.status === 'sending' ? [{ id: 'job' }] : []);
    }
    if (url.includes('/push_tokens')) return response([{ user_id: 'owner' }]);
    if (url.includes('/profiles')) return response([{ reminders: true }]);
    throw new Error(`Unexpected request ${url}`);
  }) as typeof fetch;
  try {
    equal(
      (
        await worker(
          new Request('https://example.test', {
            method: 'POST',
            headers: { Authorization: 'Bearer test-worker-secret' },
          }),
        )
      ).status,
      200,
    );
    equal(
      updates.some((v) => v.status === 'pending' && v.attempts === 1),
      true,
    );
    equal(
      urls.some((url) => url.includes('/orders')),
      false,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test('disabled maker alerts cancel queued pushes without changing orders', async () => {
  const urls: string[] = [],
    updates: any[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = String(input instanceof Request ? input.url : input),
      method = init?.method ?? 'GET';
    if (url.includes('/rpc/worker_heartbeat')) return response(null);
    urls.push(url);
    if (url.includes('/rpc/expire_reservations')) return response(0);
    if (url.includes('/rpc/queue_reminders')) return response(0);
    if (url.includes('/rpc/maker_alert_allowed')) return response(false);
    if (url.includes('expo_ticket_id=not.is.null')) return response([]);
    if (url.includes('/push_outbox') && method === 'GET')
      return response([
        {
          id: 'job',
          token: 'ExpoPushToken[test]',
          attempts: 0,
          notifications: { user_id: 'maker', order_id: 'order', body: 'Order update: assign.' },
        },
      ]);
    if (url.includes('/push_outbox') && method === 'PATCH') {
      const body = JSON.parse(String(init?.body));
      updates.push(body);
      return response(body.status === 'sending' ? [{ id: 'job' }] : []);
    }
    if (url.includes('/push_tokens')) return response([{ user_id: 'maker' }]);
    if (url.includes('/profiles')) return response([{ reminders: true }]);
    throw new Error(`Unexpected request ${url}`);
  }) as typeof fetch;
  try {
    const result = await worker(
      new Request('https://example.test', {
        method: 'POST',
        headers: { Authorization: 'Bearer test-worker-secret' },
      }),
    );
    equal(result.status, 200);
    equal(
      updates.some((v) => v.status === 'cancelled'),
      true,
    );
    equal(
      urls.some((u) => u.includes('exp.host') || u.includes('/orders')),
      false,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test(
  'Expo tickets are tracked and invalid-device receipts retire only the queued owner token',
  async () => {
    const changes: Record<string, unknown>[] = [];
    let cleanupUrl = '';
    let checkedTicket = '';
    const job = {
      id: 'job',
      token: 'ExpoPushToken[test]',
      attempts: 0,
      notification_id: 'notice',
      notifications: { user_id: 'owner', order_id: 'order', body: 'Order update' },
    };
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (url.includes('/rpc/worker_heartbeat')) return response(null);
      if (url.includes('/rpc/expire_reservations') || url.includes('/rpc/queue_reminders'))
        return response(0);
      if (url.includes('/rpc/maker_alert_allowed')) return response(true);
      if (url.includes('/push/send')) {
        equal(body.data.notification_id, 'notice');
        equal(body.channelId, 'default');
        return response({ data: [{ status: 'ok', id: 'new-ticket' }] });
      }
      if (url.includes('/push/getReceipts')) {
        checkedTicket = body.ids[0];
        return response({
          data: { 'old-ticket': { status: 'error', details: { error: 'DeviceNotRegistered' } } },
        });
      }
      if (url.includes('/push_tokens') && method === 'DELETE') {
        cleanupUrl = url;
        return response(null);
      }
      if (url.includes('/push_tokens')) return response([{ user_id: 'owner' }]);
      if (url.includes('/profiles')) return response([{ reminders: true }]);
      if (url.includes('expo_ticket_id=not.is.null'))
        return response([
          {
            ...job,
            id: 'older-job',
            expo_ticket_id: 'old-ticket',
            claimed_at: new Date(Date.now() - 30 * 60_000).toISOString(),
          },
        ]);
      if (url.includes('/push_outbox') && method === 'GET') return response([job]);
      if (url.includes('/push_outbox') && method === 'PATCH') {
        changes.push(body);
        return response(body.status === 'sending' ? [{ id: 'job' }] : []);
      }
      throw new Error(`Unexpected request ${url}`);
    }) as typeof fetch;
    try {
      const result = await worker(
        new Request('https://example.test', {
          method: 'POST',
          headers: { Authorization: 'Bearer test-worker-secret' },
        }),
      );
      equal(result.status, 200);
      equal(
        changes.some((change) => change.expo_ticket_id === 'new-ticket'),
        true,
      );
      equal(checkedTicket, 'old-ticket');
      equal(
        changes.some((change) => change.status === 'failed' && !!change.receipt_checked_at),
        true,
      );
      equal(new URL(cleanupUrl).searchParams.get('user_id'), 'eq.owner');
      equal(new URL(cleanupUrl).searchParams.has('created_at'), true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  },
);

Deno.test('tailor invitation requires administrator MFA before sending an invitation', async () => {
  const { handler: invite } = await import('./invite-maker/index.ts');
  Deno.env.set('SUPABASE_ANON_KEY', 'test-anon-key');
  let invites = 0;
  globalThis.fetch = (async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('/auth/v1/user'))
      return response({ id: 'operator', email_confirmed_at: '2026-01-01' });
    if (url.includes('/rpc/is_admin')) return response(false);
    invites++;
    throw new Error('Unexpected invitation');
  }) as typeof fetch;
  try {
    const result = await invite(
      new Request('https://example.test', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer low-assurance-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Tailor', email: 'tailor@example.test' }),
      }),
    );
    equal(result.status, 403);
    equal(invites, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
Deno.test(
  'email provider failure retries the claimed job without changing order state',
  async () => {
    const { handler: email } = await import('./email-worker/index.ts');
    Deno.env.set('RESEND_API_KEY', 'test-email-key');
    Deno.env.set('EMAIL_FROM', 'orders@example.test');
    const writes: unknown[] = [];
    globalThis.fetch = (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/rpc/worker_heartbeat')) return response(null);
      if (url.includes('/rpc/claim_email_jobs'))
        return response([{ id: 'email-job', email: 'customer@example.test', attempts: 1 }]);
      if (url.includes('api.resend.com')) return response({}, 503);
      if (url.includes('/email_outbox')) {
        writes.push(JSON.parse(String(init?.body)));
        return response([]);
      }
      throw new Error(`Unexpected write ${url}`);
    }) as typeof fetch;
    try {
      const result = await email(
        new Request('https://example.test', {
          method: 'POST',
          headers: { Authorization: 'Bearer test-worker-secret' },
        }),
      );
      equal(result.status, 200);
      equal(writes.length, 1);
      equal((writes[0] as { status: string }).status, 'pending');
    } finally {
      globalThis.fetch = originalFetch;
      Deno.env.delete('RESEND_API_KEY');
      Deno.env.delete('EMAIL_FROM');
    }
  },
);
