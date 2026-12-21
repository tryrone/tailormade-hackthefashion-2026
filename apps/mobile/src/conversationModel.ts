import type { Message } from '@tailormade/core';

/** Keep the conversation scoped to this order, regardless of the workspace page order. */
export function conversationMessages(messages: Message[], orderId: string) {
  return messages
    .filter((message) => message.order_id === orderId)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

export function conversationSender(
  senderId: string,
  viewerId: string,
  customerId: string,
  tailorId: string | null,
) {
  if (senderId === viewerId) return 'You';
  if (senderId === customerId) return 'Customer';
  if (senderId === tailorId) return 'Tailor';
  return 'Order participant';
}

export function conversationDay(value: string) {
  const date = new Date(value);
  return Number.isNaN(+date)
    ? 'Date unavailable'
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function conversationTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(+date)
    ? 'Time unavailable'
    : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
