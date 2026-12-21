import {
  missingMeasurements,
  validateMeasurements,
  type Garment,
  type MeasurementValues,
  type Order,
  type Profile,
} from '@tailormade/core';
import { addressDetails, addressProblem, type AddressDetails } from './addressModel';

export function requestMissingMeasurements(values: MeasurementValues, garment: Garment) {
  return [
    ...new Set([
      ...(values.height ? [] : ['height' as const]),
      ...missingMeasurements(values, garment),
    ]),
  ];
}

export function requestDetailsProblem(
  profile: Profile | undefined,
  values: MeasurementValues,
  garment: Garment,
  delivery: Partial<AddressDetails> | undefined,
): string | null {
  if (!profile || profile.name.trim().length < 2)
    return 'Complete your full name in Personal details.';
  if (
    !['male', 'female'].includes(profile.gender || '') ||
    !['masculine', 'feminine'].includes(profile.body_form || '')
  )
    return 'Save your body model in Personal details.';
  if (requestMissingMeasurements(values, garment).length)
    return 'Save your height and all required outfit measurements before sending your request.';
  const measurementError = validateMeasurements(values)[0];
  if (measurementError) return measurementError;
  if (!delivery) return 'Choose a saved delivery address or add a new one.';
  return addressProblem(addressDetails(delivery));
}

export const requestSteps = ['Your outfit', 'Delivery & budget', 'Review'] as const;
export function deliveryProblem(budget: string, date: string, address: string, today: string) {
  if (!Number.isFinite(Number(budget)) || Number(budget) <= 0)
    return 'Enter a budget greater than zero.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today)
    return 'Choose today or a future preferred delivery date.';
  if (address.trim().length < 10)
    return 'Enter a full delivery address, including your Lagos area.';
  return null;
}
export function customerNextAction(
  order: Order,
  publishedQuote: boolean,
  pendingChange: boolean,
  hasIssue: boolean,
) {
  if (hasIssue)
    return {
      title: 'Your issue is under review',
      detail: 'Keep supporting details and messages with your order.',
      target: 'help',
    };
  if (['cancelled', 'refunded'].includes(order.status))
    return {
      title: order.status === 'refunded' ? 'Your order was refunded' : 'Your request was cancelled',
      detail: 'Your order details remain available. Contact us if you need help.',
      target: 'help',
    };
  if (['cancel_requested', 'refund_pending'].includes(order.status))
    return {
      title:
        order.status === 'refund_pending'
          ? 'Your refund is being reviewed'
          : 'Your cancellation is being reviewed',
      detail:
        'We’ll update this request after the operator confirms the outcome. You can contact us for help.',
      target: 'help',
    };
  if (pendingChange)
    return {
      title: 'Review a proposed change',
      detail: 'Your approval is needed before the change can go ahead.',
      target: 'changes',
    };
  if (order.status === 'awaiting_payment')
    return {
      title: order.approved_spec ? 'Complete your payment' : 'Check your price',
      detail: order.approved_spec
        ? 'You have agreed to the price. Pay securely when you are ready.'
        : 'Check the design, full price and dates before you agree. Payment comes after that.',
      target: 'quote',
    };
  if (publishedQuote && ['requested', 'assigned', 'quoted'].includes(order.status))
    return {
      title: 'Your price is ready',
      detail: 'Review the price, design and dates before approving.',
      target: 'quote',
    };
  if (order.status === 'dispatched')
    return {
      title: 'Your outfit is on its way',
      detail: 'Check delivery details and confirm receipt when it arrives.',
      target: 'delivery',
    };
  if (order.delivered_at)
    return {
      title: 'How does your outfit fit?',
      detail: 'Share feedback or report a concern within seven days where possible.',
      target: 'help',
    };
  const stages: Record<string, { title: string; detail: string }> = {
    assigned: {
      title: 'Your tailor is reviewing the design',
      detail: 'We’ll notify you when your price is ready. You can message us anytime.',
    },
    quoted: {
      title: 'Your price is being prepared',
      detail: 'We’ll notify you when it is ready to review.',
    },
    paid: {
      title: 'Your payment is confirmed',
      detail: 'Your outfit will move into production after the agreed preparation.',
    },
    in_production: {
      title: 'Your outfit is being made',
      detail: 'Your tailor is working from the approved design and measurements.',
    },
    quality_check: {
      title: 'Your outfit is being checked',
      detail: 'Measurements, finishing and approved details are checked before dispatch.',
    },
    ready: {
      title: 'Your outfit is ready for dispatch',
      detail: 'Delivery is being coordinated. We’ll update your order when it is on its way.',
    },
  };
  if (stages[order.status]) return { ...stages[order.status], target: 'messages' };
  return {
    title:
      order.status === 'requested'
        ? 'Your request is being reviewed'
        : 'We’re working on your outfit',
    detail: 'We’ll notify you when there’s something to review. You can message us anytime.',
    target: 'messages',
  };
}
