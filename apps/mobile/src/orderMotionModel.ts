export type WindowRect = { x: number; y: number; width: number; height: number };
export type OrderOrigin = WindowRect & { orderId: string; capturedAt: number };
let pending: OrderOrigin | null = null;
export function validRect(r: WindowRect) {
  return (
    [r.x, r.y, r.width, r.height].every(Number.isFinite) &&
    r.width >= 1 &&
    r.height >= 1 &&
    r.width <= 5000 &&
    r.height <= 10000
  );
}
export function saveOrderOrigin(origin: OrderOrigin) {
  pending = validRect(origin) ? origin : null;
}
export function hasOrderOrigin(orderId: string, now = Date.now()) {
  return Boolean(
    pending &&
    pending.orderId === orderId &&
    now >= pending.capturedAt &&
    now - pending.capturedAt <= 1500,
  );
}
export function takeOrderOrigin(orderId: string, now = Date.now()) {
  const result = pending;
  pending = null;
  return result &&
    result.orderId === orderId &&
    now >= result.capturedAt &&
    now - result.capturedAt <= 1500
    ? result
    : null;
}
export function clearOrderOrigin() {
  pending = null;
}
export function cardTransform(source: WindowRect, target: WindowRect) {
  if (!validRect(source) || !validRect(target)) return null;
  return {
    x: source.x + source.width / 2 - target.x - target.width / 2,
    y: source.y + source.height / 2 - target.y - target.height / 2,
    scaleX: source.width / target.width,
    scaleY: source.height / target.height,
  };
}
