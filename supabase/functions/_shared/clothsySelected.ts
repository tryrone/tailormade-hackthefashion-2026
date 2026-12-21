import { validateMediaSignature } from './mediaBytes.ts';
export const clothsyApi = 'https://api.clothsyai.fabricvton.com';
export const clothsyUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maximumImageBytes = 1_500_000;

// The personal staging tester remains enabled. The optional judge access is
// a second, exact authenticated user and expires rather than widening the pilot.
export function clothsySelectedAccountAllowed(
  owner: string,
  tester: string,
  judge?: string,
  judgeUntil?: string,
  now = Date.now(),
) {
  if (owner === tester) return true;
  if (!judge || !judgeUntil || !clothsyUuid.test(judge) || owner !== judge) return false;
  const expiry = Date.parse(judgeUntil);
  return Number.isFinite(expiry) && now < expiry;
}

export function parseClothsyInput(input: unknown) {
  if (typeof input !== 'string' || input.length > 2_000_060) throw new Error('image_limit');
  const matched = input.match(/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!matched) throw new Error('invalid_image');
  const bytes = Uint8Array.from(atob(matched[2]), (c) => c.charCodeAt(0));
  if (bytes.byteLength < 16 || bytes.byteLength > maximumImageBytes) throw new Error('image_limit');
  validateMediaSignature(matched[1], bytes);
  return { bytes, type: matched[1] };
}

export function clothsyResultUrl(value: unknown) {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    return u.origin === clothsyApi && u.pathname.startsWith('/i/') && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}

export function clothsyPublicFailure(code: unknown, status?: number) {
  if (status === 402) return 'provider_quota';
  if (status === 429) return 'provider_busy';
  switch (code) {
    case 'PERSON_PHOTO_REJECTED':
      return 'model_rejected';
    case 'GARMENT_REJECTED':
      return 'garment_rejected';
    case 'IMAGE_REJECTED':
      return 'image_rejected';
    case 'INVALID_IMAGE_ID':
      return 'expired';
    default:
      return 'provider_unavailable';
  }
}
