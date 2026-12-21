/** Calendar dates never pass through a UTC midnight conversion. */
export const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function parseDate(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
  return localDate(d) === value ? d : null;
}
export function fullDate(value: string) {
  const d = parseDate(value);
  if (!d) return value || 'To be confirmed';
  const n = d.getDate(),
    suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
  return `${n}${suffix} of ${d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
}
export function relativeDate(value: string, now = new Date()) {
  const d = parseDate(value);
  if (!d) return '';
  const days = Math.round(
    (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      86400000,
  );
  if (!days) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 0) return `${Math.abs(days)} ${days === -1 ? 'day' : 'days'} overdue`;
  if (days < 14) return `In ${days} days`;
  return `In about ${Math.round(days / 7)} weeks`;
}
export const dateSummary = (v: string, overdue = false) => {
  const relative = relativeDate(v);
  return `${fullDate(v)}${parseDate(v) ? ` · ${overdue ? relative : relative.replace('overdue', 'ago')}` : ''}`;
};
