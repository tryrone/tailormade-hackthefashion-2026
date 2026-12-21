// Only PlaceReference may cross a persistence boundary. PlaceLocation is transient Google content.
export type PlaceReference = { place_id: string };
export function placeReference(value: PlaceReference | null | undefined): PlaceReference | null {
  return value && /^[A-Za-z0-9_-]{1,256}$/.test(value.place_id)
    ? { place_id: value.place_id }
    : null;
}
export type PlaceAddressComponent = {
  long_text: string;
  short_text: string;
  types: string[];
  language_code?: string;
};
export type PlaceLocation = {
  place_id: string;
  place_name?: string;
  formatted_address: string;
  latitude: number;
  longitude: number;
  street?: string;
  city?: string;
  state?: string;
  country?: string;
  country_code?: string;
  postal_code?: string;
  address_components?: PlaceAddressComponent[];
  retrieved_at?: string;
  attributions?: { provider: string; provider_uri?: string }[];
};
