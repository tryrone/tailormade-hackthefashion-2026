import type { Order, Workspace } from '@tailormade/core';
/** A read-only description of server state, never authorization to change it. */
export function makerNextStep(order: Order, data?: Workspace | null) {
  const step = (
    title: string,
    detail: string,
    action: string,
    target: string,
    attention = false,
  ) => ({ title, detail, action, target, attention });
  switch (order.status) {
    case 'assigned':
      return order.accepted_at
        ? step(
            'Prepare a price',
            'Accepting the job does not mean you can start making it. Send your price to Studio first.',
            'Prepare a price',
            'quote',
            true,
          )
        : step(
            'Can you make this?',
            'Check the photo, measurements and date. Accepting means you will prepare a price, not start work.',
            'Review this job',
            'accept',
            true,
          );
    case 'quoted':
      return step(
        'Do not start yet',
        'Studio is checking your price. The customer has not paid a verified price yet.',
        'Review sent price',
        order.accepted_at ? 'quote' : 'details',
      );
    case 'awaiting_payment':
      return data?.quotes.find((q) => q.id === order.quote_id)?.status === 'approved'
        ? step(
            'Waiting for payment',
            'The customer approved the price. Wait for payment to be checked. A receipt or screenshot is not verified payment.',
            'Check job status',
            'refresh',
          )
        : step(
            'Waiting for the customer',
            'The customer needs to approve the price. Do not start making yet.',
            'Check job status',
            'refresh',
          );
    case 'paid':
      return step(
        'Payment checked',
        'Read the approved details and measurements before starting. The server checks whether work can start.',
        'Start making',
        'start',
        true,
      );
    case 'in_production': {
      const inspection = data?.events
        .filter((e) => e.order_id === order.id && e.kind === 'inspect')
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return inspection?.detail.passed === false
        ? step(
            'A correction is needed',
            String(
              inspection.detail.notes ||
                'Read the inspection notes, fix the work and send it for another check.',
            ),
            'Add a photo of the fix',
            'progress',
            true,
          )
        : step(
            'Making the outfit',
            'Follow the approved details. Add a photo of the work you have done.',
            'Add progress photo',
            'progress',
            true,
          );
    }
    case 'quality_check':
      return step(
        'Waiting for inspection',
        'Sending work for inspection is not a pass. Only the named inspector can record the result.',
        'See inspection checklist',
        'inspection',
      );
    case 'ready':
      return step(
        'Inspection passed',
        'Ask Studio how to hand over this outfit. Handover is not delivery to the customer or a payment record.',
        'Ask Studio about handover',
        'support',
        true,
      );
    case 'dispatched':
      return step(
        'On the way to the customer',
        'Dispatch is recorded. Customer delivery is not confirmed yet.',
        'See job details',
        'details',
      );
    case 'delivered':
      return step(
        'Delivered',
        'Customer delivery is recorded. Check Money for recorded transfers and any amount still due.',
        'See money records',
        'money',
      );
    case 'cancelled':
      return step(
        'Job cancelled',
        'This job is closed. You can still review the original design and job history.',
        'See job details',
        'details',
      );
    default:
      return step(
        'Check this job',
        'Review the recorded status. Ask Studio if you are unsure what to do next.',
        'See job details',
        'details',
      );
  }
}
export function makerStage(order: Order, data?: Workspace | null) {
  if (order.status === 'assigned') return order.accepted_at ? 'Prepare a price' : 'New job';
  if (order.status === 'quoted') return 'Studio checking price';
  if (order.status === 'awaiting_payment')
    return data?.quotes.find((q) => q.id === order.quote_id)?.status === 'approved'
      ? 'Waiting for payment'
      : 'Waiting for customer';
  return (
    (
      {
        paid: 'Payment checked',
        in_production: 'Making',
        quality_check: 'Waiting for inspection',
        ready: 'Inspection passed',
        dispatched: 'Sent for delivery',
        delivered: 'Delivered',
      } as Record<string, string>
    )[order.status] || order.status.replaceAll('_', ' ')
  );
}
export function makerTotals(data: Workspace, orderId?: string) {
  const payments = (data.maker_payments || []).filter((p) => !orderId || p.order_id === orderId);
  const making = payments.reduce((n, p) => n + (p.making_kobo || 0), 0);
  const materials = payments.reduce((n, p) => n + (p.materials_kobo || 0), 0);
  const received = payments.reduce((n, p) => n + p.amount_kobo, 0);
  return { making, materials, received, unallocated: received - making - materials };
}
export const activeProduction = (o: Order) => ['in_production', 'quality_check'].includes(o.status);
