import { createOutfitPreview, type OutfitPreview } from './outfitPreview';
import { relevantMeasurements } from './measurements';
import type { Workspace } from './index';
export function demoWorkspace(role: 'customer' | 'tailor' | 'admin' = 'customer'): Workspace {
  const customer = '00000000-0000-0000-0000-000000000001',
    tailor = '00000000-0000-0000-0000-000000000002';
  const spec = {
    fabric: 'Cotton linen blend · swatch approval pending',
    colour: 'Warm sand',
    cut: 'Camp-collar shirt and straight-leg trousers',
    fit: 'relaxed',
    details: 'Single chest pocket, concealed trouser fastening',
    production_date: '2026-12-10',
    delivery_start: '2026-12-11',
    delivery_end: '2026-12-14',
  };
  const workspace: Workspace = {
    role,
    profile: {
      id: role === 'tailor' ? tailor : customer,
      name: role === 'tailor' ? 'Studio maker' : 'Alex',
      maker_status: role === 'tailor' ? 'approved' : 'none',
      reminders: false,
      gender: 'male',
      body_form: 'masculine',
    },
    measurement: null,
    orders: [
      {
        id: '00000000-0000-0000-0000-000000000010',
        customer_id: customer,
        tailor_id: tailor,
        garment: 'matching_set',
        title: 'The everyday linen set',
        brief: 'A relaxed two-piece for slow weekends. Natural texture, clean lines.',
        fit: 'relaxed',
        preferences: 'Sand colour, breathable fabric',
        budget_kobo: 6500000,
        desired_date: '2026-12-14',
        address: 'Sample delivery address · Lagos',
        status: 'in_production',
        created_at: '2026-10-20T12:00:00Z',
        measurement_snapshot: {
          neck: 39,
          chest: 100,
          waist: 84,
          abdomen: 88,
          hip: 99,
          shoulder: 46,
          back: 45,
          sleeve: 62,
          upperArm: 33,
          wrist: 17,
          thigh: 58,
          knee: 38,
          calf: 38,
          ankle: 23,
          inseam: 79,
          outseam: 104,
          crotch: 26,
        },
        approved_spec: spec,
        quote_id: 'demo-quote',
        tracking: null,
        delivered_at: null,
      },
    ],
    quotes: [
      {
        id: 'demo-quote',
        order_id: '00000000-0000-0000-0000-000000000010',
        version: 1,
        spec,
        fabric_kobo: 1800000,
        making_kobo: 3000000,
        service_kobo: 720000,
        delivery_kobo: 300000,
        total_kobo: 5820000,
        status: 'approved',
        created_at: '2026-10-20T12:00:00Z',
      },
    ],
    messages: [
      {
        id: 'demo-message',
        order_id: '00000000-0000-0000-0000-000000000010',
        sender_id: tailor,
        body: 'Your fabric is ready. I’ll share a progress photo once the first seams are finished.',
        created_at: '2026-10-20T12:00:00Z',
      },
    ],
    attachments: [],
    notifications: [],
    changes: [],
    issues: [],
    events: [],
    deletions: [],
    makers: [{ id: tailor, name: 'Sample studio', maker_status: 'approved', reminders: false }],
    metrics: { requests: 1, quoted: 1, paid: 1, delivered: 0, issues: 0, service_kobo: 720000 },
    pilot:
      role === 'admin'
        ? {
            enabled: false,
            makers_assessed: false,
            coverage: '',
            inspector: '',
            inspector_available: false,
            payments_ready: false,
            policies_reviewed: false,
            devices_verified: false,
            reserve_kobo: 0,
            committed_kobo: 0,
            capacity: 2,
            budget_kobo: 25000000,
          }
        : null,
  };
  if (role === 'tailor') {
    workspace.profile.name = 'Ade';
    workspace.maker_inspector = 'Sample inspector · Lagos';
    workspace.maker_settings = [
      {
        user_id: tailor,
        studio_name: 'Ade Studio',
        area: 'Yaba, Lagos',
        phone: '+234 800 000 0000',
        categories: ['shirt', 'trousers', 'matching_set'],
        capacity: 2,
        paused: false,
        next_available: '2026-11-13',
        payout_name: 'Ade Adebayo',
        payout_bank: 'Example Bank',
        payout_last4: '4821',
        payout_verified: true,
      },
    ];
    workspace.maker_requests = [];
    const base = workspace.orders[0],
      quote = workspace.quotes[0];
    base.accepted_at = '2026-10-15T12:00:00Z';
    base.address = '';
    const samples: [string, string, OrderStatus, number, number][] = [
      ['1042', 'The olive overshirt', 'assigned', 2400000, 1200000],
      ['1039', 'Everyday cotton trousers', 'accepted', 2000000, 900000],
      ['1035', 'The weekend set', 'quoted', 3000000, 1800000],
      ['1033', 'A shirt for slow Sundays', 'paid', 1800000, 800000],
      ['1031', 'The navy cotton shirt', 'awaiting_payment', 1800000, 800000],
      ['1024', 'Straight-leg essentials', 'quality_check', 2200000, 1000000],
      ['1018', 'The sand linen set', 'delivered', 3000000, 1800000],
      ['1012', 'A classic cotton shirt', 'delivered', 2400000, 1400000],
    ];
    for (const [suffix, title, status, making, fabric] of samples) {
      const id = `00000000-0000-0000-0000-${suffix.padStart(12, '0')}`;
      const garment =
        title.includes('trousers') || suffix === '1024'
          ? 'trousers'
          : title.includes('set')
            ? 'matching_set'
            : 'shirt';
      const quoteId = `sample-quote-${suffix}`,
        accepted = status !== 'assigned';
      workspace.orders.push({
        ...base,
        id,
        title,
        garment,
        measurement_snapshot: relevantMeasurements(base.measurement_snapshot || {}, garment),
        status: status === 'accepted' ? 'assigned' : status,
        accepted_at: accepted ? '2026-10-15T12:00:00Z' : null,
        quote_id: ['assigned', 'accepted'].includes(status) ? null : quoteId,
        approved_spec: ['paid', 'quality_check', 'delivered'].includes(status) ? spec : null,
        delivered_at: status === 'delivered' ? '2026-10-18T12:00:00Z' : null,
      });
      if (!['assigned', 'accepted'].includes(status))
        workspace.quotes.push({
          ...quote,
          id: quoteId,
          order_id: id,
          making_kobo: making,
          fabric_kobo: fabric,
          total_kobo: making + fabric + Math.round((making + fabric) * 0.15) + 300000,
          status:
            status === 'quoted'
              ? 'draft'
              : status === 'awaiting_payment'
                ? 'published'
                : 'approved',
        });
    }
    workspace.maker_payments = workspace.orders
      .filter((o) => o.status === 'delivered' || o.status === 'quality_check')
      .map((o) => {
        const q = workspace.quotes.find((q) => q.id === o.quote_id)!;
        return {
          id: `sample-transfer-${o.id}`,
          order_id: o.id,
          amount_kobo: q.fabric_kobo + (o.status === 'delivered' ? q.making_kobo : 0),
          materials_kobo: q.fabric_kobo,
          making_kobo: o.status === 'delivered' ? q.making_kobo : 0,
          reference: `TM-${o.id.slice(-4)}-SAMPLE`,
          created_at: '2026-10-18T12:00:00Z',
        };
      });
    workspace.notifications = [
      {
        id: 'sample-maker-notification',
        order_id: workspace.orders[1].id,
        body: 'New assignment: The olive overshirt. Review the brief and proposed schedule.',
        created_at: '2026-10-20T12:00:00Z',
        read_at: null,
      },
    ];
  }
  const sampleMeasurements = { ...workspace.orders[0].measurement_snapshot, height: 175 };
  workspace.measurement = {
    id: 'sample-measurements',
    values_cm: sampleMeasurements,
    source: 'helper',
    confirmed_at: '2026-10-20T12:00:00Z',
    body_form: 'masculine',
  };
  workspace.orders.forEach((order) => {
    order.outfit_preview = createOutfitPreview(
      sampleMeasurements,
      'masculine',
      order.garment,
      order.fit as OutfitPreview['fit'],
      'navy',
    );
  });
  // Fictional inbox dates follow the preview day so grouping remains inspectable.
  const now = new Date();
  const ago = (hours: number) => new Date(+now - hours * 3600000).toISOString();
  const firstOrder = workspace.orders[0]?.id || null;
  workspace.notifications = [
    {
      id: 'sample-update-1',
      order_id: role === 'tailor' ? workspace.orders[1].id : firstOrder,
      body:
        role === 'tailor'
          ? 'New assignment: The olive overshirt. Review the brief and proposed schedule.'
          : 'Your quote is ready to review. Check the fabric, fit and agreed details before approving.',
      created_at: ago(0.2),
      read_at: null,
    },
    {
      id: 'sample-update-2',
      order_id: firstOrder,
      body: 'A new message about your outfit is waiting in the order conversation.',
      created_at: ago(2),
      read_at: null,
    },
    {
      id: 'sample-update-3',
      order_id: null,
      body: 'Measurement reminder: check whether your saved measurements are still current before your next order.',
      created_at: ago(25),
      read_at: null,
    },
    {
      id: 'sample-update-4',
      order_id: firstOrder,
      body: 'Payment verified for your outfit. View the order for the next step.',
      created_at: ago(28),
      read_at: ago(26),
    },
    {
      id: 'sample-update-5',
      order_id: null,
      body: 'Your account preferences have been updated.',
      created_at: ago(80),
      read_at: ago(70),
    },
  ];
  return workspace;
}
type OrderStatus =
  'assigned' | 'accepted' | 'quoted' | 'paid' | 'awaiting_payment' | 'quality_check' | 'delivered';
