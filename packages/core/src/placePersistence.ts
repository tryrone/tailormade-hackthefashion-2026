import { placeReference } from './placeLocation';

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
export const hasGoogleDetails = (value: unknown) =>
  object(value) && 'place_id' in value && Object.keys(value).some((key) => key !== 'place_id');

/** Scrub old drafts as well as current writes. Customer text is never sourced from Google. */
export function scrubGoogleContent(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrubGoogleContent);
  if (!object(value)) return value;
  if ('place_id' in value) return placeReference({ place_id: String(value.place_id) });
  const result = Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, scrubGoogleContent(item)]),
  );
  if (hasGoogleDetails(value.location)) {
    // Legacy editors copied provider text into these fields. Ask for independent re-entry.
    result.street = '';
    result.city = '';
    result.addressNeedsReview = true;
  }
  if (
    hasGoogleDetails(value.deliveryLocation) ||
    hasGoogleDetails(value.delivery_location) ||
    (object(value.selectedAddress) && hasGoogleDetails(value.selectedAddress.location))
  ) {
    result.address = '';
    result.addressNeedsReview = true;
    if (object(result.delivery_details)) {
      result.delivery_details = { ...result.delivery_details, street: '', city: '' };
    }
  }
  return result;
}
