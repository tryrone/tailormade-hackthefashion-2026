import type { SupabaseClient } from '@supabase/supabase-js';
export type StyleLook = {
  id: string;
  title: string;
  category: 'dress' | 'shirt' | 'trousers' | 'matching_set' | 'accessory';
  description: string;
  image_url: string;
  published: boolean;
  updated_at: string;
};
export type SourcingRequest = {
  id: string;
  customer_id: string;
  title: string;
  brief: string;
  size: string;
  budget_kobo: number;
  desired_date: string;
  reference_path: string | null;
  reference_url: string;
  status: 'requested' | 'options_ready' | 'selected' | 'closed';
  selected_option_id: string | null;
  revision: number;
  created_at: string;
};
export type SourcingOption = {
  id: string;
  request_id: string;
  title: string;
  retailer: string;
  retailer_url: string;
  image_url: string;
  size: string;
  price_kobo: number;
  delivery_notes: string;
  published: boolean;
};
export type SourcingMessage = {
  id: string;
  request_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};
export type StyleCursor = { time: string; id: string };
export type StyleQuery = {
  requestsBefore?: StyleCursor;
  looksBefore?: StyleCursor;
  lookId?: string;
  savedOnly?: boolean;
  search?: string;
  category?: string;
};
export type StyleWorkspace = {
  next_requests?: StyleCursor | null;
  next_looks?: StyleCursor | null;
  looks: StyleLook[];
  saved_ids: string[];
  requests: SourcingRequest[];
  options: SourcingOption[];
  messages: SourcingMessage[];
};

/** Append one independently paginated collection without resetting the other collection. */
export function mergeStylePage(
  base: StyleWorkspace,
  page: StyleWorkspace,
  kind: 'requests' | 'looks',
): StyleWorkspace {
  const merge = <T extends { id: string }>(a: T[], b: T[]) =>
    Array.from(new Map([...a, ...b].map((v) => [v.id, v])).values());
  return kind === 'looks'
    ? {
        ...base,
        looks: merge(base.looks, page.looks),
        saved_ids: page.saved_ids,
        next_looks: page.next_looks,
      }
    : {
        ...base,
        requests: merge(base.requests, page.requests),
        options: merge(base.options, page.options),
        messages: merge(base.messages, page.messages),
        next_requests: page.next_requests,
      };
}

export const emptyStyleWorkspace = (): StyleWorkspace => ({
  looks: [],
  saved_ids: [],
  requests: [],
  options: [],
  messages: [],
});
/** Fictional catalogue used only by the existing explicitly labelled read-only preview. */
export function demoStyleWorkspace(
  customerId = '00000000-0000-4000-8000-000000000010',
): StyleWorkspace {
  const items = [
    ['The Sunday dress', 'dress'],
    ['The easy linen shirt', 'shirt'],
    ['A little peach moment', 'dress'],
    ['The perfect wide leg', 'trousers'],
    ['Your everyday plus-one', 'accessory'],
  ] as const;
  return {
    ...emptyStyleWorkspace(),
    looks: items.map(([title, category], i) => ({
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      title,
      category,
      description: 'Illustrated inspiration for a personal style brief. Sample preview only.',
      image_url: '',
      published: true,
      updated_at: '2026-11-16T00:00:00Z',
    })),
    saved_ids: ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'],
    requests: [
      {
        id: '00000000-0000-4000-8000-000000000006',
        customer_id: customerId,
        title: 'The Sunday dress',
        brief: 'A simple midi dress with a little room to move. Fictional read-only example.',
        size: 'M',
        budget_kobo: 5500000,
        desired_date: '2026-12-12',
        reference_path: null,
        reference_url: '',
        status: 'options_ready',
        selected_option_id: null,
        revision: 1,
        created_at: '2026-11-16T12:00:00Z',
      },
    ],
    options: [4850000, 4500000].map((price, i) => ({
      id: `00000000-0000-4000-8000-00000000000${i + 7}`,
      request_id: '00000000-0000-4000-8000-000000000006',
      title: i ? 'An everyday linen alternative' : 'A violet midi possibility',
      retailer: 'Illustrative sample boutique',
      retailer_url: 'https://example.com/illustrative-option',
      image_url: '',
      size: 'M · confirm retailer sizing',
      price_kobo: price,
      delivery_notes:
        'Fictional option for previewing the shortlist. Real listings require a staff stock and delivery check.',
      published: true,
    })),
    messages: [
      {
        id: '00000000-0000-4000-8000-000000000009',
        request_id: '00000000-0000-4000-8000-000000000006',
        sender_id: 'sample-stylist',
        body: 'We’ve brought two possibilities together for your review. This is an illustrative conversation.',
        created_at: '2026-11-16T12:05:00Z',
      },
    ],
  };
}
export function retailerUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^[a-z0-9][a-z0-9.\-]*\.[a-z]{2,}$/i.test(u.hostname)
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function stylistApi(
  client: SupabaseClient,
  randomUUID: () => string = () => globalThis.crypto.randomUUID(),
) {
  const pending = new Map<string, Record<string, unknown>>();
  return {
    async load(detailId?: string, query: StyleQuery = {}): Promise<StyleWorkspace> {
      const { data, error } = await client.rpc('style_workspace', {
        detail_id: detailId || null,
        before_time: query.requestsBefore?.time || null,
        before_id: query.requestsBefore?.id || null,
        look_id: query.lookId || null,
        saved_only: query.savedOnly || false,
        search_text: query.search?.trim() || null,
        category_filter: query.category || null,
        looks_before_time: query.looksBefore?.time || null,
        looks_before_id: query.looksBefore?.id || null,
      });
      if (error) throw error;
      return data;
    },
    async command(action: string, payload: Record<string, unknown> = {}): Promise<{ id: string }> {
      const fingerprint = JSON.stringify([action, payload]);
      const input = pending.get(fingerprint) || { ...payload, request_id: randomUUID() };
      pending.set(fingerprint, input);
      const { data, error } = await client.rpc('style_command', { action, payload: input });
      if (error) {
        if (['P0001', '42501', '23514', '23505', '22P02'].includes(error.code))
          pending.delete(fingerprint);
        throw error;
      }
      pending.delete(fingerprint);
      return data;
    },
    async reference(userId: string, bytes: ArrayBuffer, contentType: string): Promise<string> {
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(contentType) ||
        bytes.byteLength > 5242880
      )
        throw new Error('Choose a JPG, PNG or WebP smaller than 5 MB.');
      const path = `${userId}/${randomUUID()}.${contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'}`;
      const { error } = await client.storage
        .from('style-references')
        .upload(path, bytes, { contentType, upsert: false });
      if (error) throw error;
      return path;
    },
    async referenceUrl(path: string) {
      const { data, error } = await client.storage
        .from('style-references')
        .createSignedUrl(path, 300);
      if (error) throw error;
      return data.signedUrl;
    },
  };
}
