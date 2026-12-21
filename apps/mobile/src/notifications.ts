import type { Workspace } from '@tailormade/core';
import type { Href } from 'expo-router';
export type Update = Workspace['notifications'][number];

export function updateDestination(item: Update): Href | null {
  if (item.ticket_id) return { pathname: '/support', params: { id: item.ticket_id } };
  if (!item.order_id) return null;
  if (item.preview_id)
    return {
      pathname: '/order/[id]/preview',
      params: { id: item.order_id, preview_id: item.preview_id },
    };
  return { pathname: '/order/[id]', params: { id: item.order_id } };
}

export function newestUnreadUpdates(updates: Update[], after: string) {
  return updates
    .filter((item) => !item.read_at && item.created_at > after)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}
/** Presentation hints only: never infer an action, priority or order state from prose. */
export function updateKind(body: string) {
  const b = body.toLowerCase();
  if (/measurement|fit file/.test(b))
    return { title: 'Your fit file', icon: 'fit' as const, bg: '#EEE7F7', color: '#654182' };
  if (/new assignment|assigned to you/.test(b))
    return { title: 'A new assignment', icon: 'maker' as const, bg: '#FAEED6', color: '#805616' };
  if (/payment|paid|payout|refund/.test(b))
    return { title: 'Payment update', icon: 'earnings' as const, bg: '#E6F1E8', color: '#285C3C' };
  if (/message|reply|replied/.test(b))
    return {
      title: 'A conversation update',
      icon: 'message' as const,
      bg: '#E5EDF9',
      color: '#325F92',
    };
  if (/dispatch|delivery|delivered|tracking/.test(b))
    return { title: 'Delivery update', icon: 'delivery' as const, bg: '#E0F1EF', color: '#216660' };
  if (/inspection|quality/.test(b))
    return { title: 'Inspection update', icon: 'shield' as const, bg: '#EEE7F7', color: '#654182' };
  if (/quote|specification/.test(b))
    return { title: 'Quote & details', icon: 'orders' as const, bg: '#FAEED6', color: '#805616' };
  return {
    title: 'An update for you',
    icon: 'notification' as const,
    bg: '#EEEAE3',
    color: '#5D5A55',
  };
}
function calendarDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}
export function updateGroup(value: string, now = new Date()) {
  const date = new Date(value);
  if (!Number.isFinite(+date)) return 'Earlier';
  const days = Math.round((calendarDay(now) - calendarDay(date)) / 86400000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : 'Earlier';
}
export function updateTime(value: string, now = new Date()) {
  const date = new Date(value),
    minutes = Math.floor((+now - +date) / 60000);
  if (!Number.isFinite(+date)) return 'Date unavailable';
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440 && updateGroup(value, now) === 'Today')
    return `${Math.floor(minutes / 60)}h ago`;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
export function groupedUpdates(items: Update[], unreadOnly: boolean, now = new Date()) {
  const sorted = items
    .filter((n) => !unreadOnly || !n.read_at)
    .slice()
    .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
  return ['Today', 'Yesterday', 'Earlier']
    .map((label) => ({
      label,
      items: sorted.filter((n) => updateGroup(n.created_at, now) === label),
    }))
    .filter((g) => g.items.length);
}
