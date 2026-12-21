import type {
  PlaceAddressComponent,
  PlaceLocation,
} from '../../../packages/core/src/placeLocation';

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown, limit: number) =>
  typeof value === 'string' ? value.trim().slice(0, limit) : '';

// Only copy expected fields. Never trust a suggestion's coordinates or an arbitrary payload.
export function placeFromDetails(
  input: unknown,
  expectedId: string,
  predictionName = '',
  now = new Date(),
): PlaceLocation {
  const detail = record(input);
  const location = record(detail.location);
  if (
    detail.id !== expectedId ||
    !/^[A-Za-z0-9_-]{1,256}$/.test(expectedId) ||
    typeof detail.formattedAddress !== 'string' ||
    detail.formattedAddress.trim().length < 5 ||
    detail.formattedAddress.length > 500 ||
    typeof location.latitude !== 'number' ||
    !Number.isFinite(location.latitude) ||
    Math.abs(location.latitude) > 90 ||
    typeof location.longitude !== 'number' ||
    !Number.isFinite(location.longitude) ||
    Math.abs(location.longitude) > 180
  )
    throw new Error('Choose a more specific address, or enter it manually.');
  const components: PlaceAddressComponent[] = (
    Array.isArray(detail.addressComponents) ? detail.addressComponents.slice(0, 32) : []
  ).flatMap((value) => {
    const component = record(value);
    const long = text(component.longText, 200);
    const types = Array.isArray(component.types)
      ? component.types
          .filter(
            (type): type is string => typeof type === 'string' && /^[a-z0-9_]{1,80}$/.test(type),
          )
          .slice(0, 10)
      : [];
    if (!long || !types.length) return [];
    const language = text(component.languageCode, 20);
    return [
      {
        long_text: long,
        short_text: text(component.shortText, 200) || long,
        types,
        ...(language ? { language_code: language } : {}),
      },
    ];
  });
  const component = (type: string) => components.find((part) => part.types.includes(type));
  const part = (type: string) => component(type)?.long_text || '';
  const street = [part('street_number'), part('route')].filter(Boolean).join(' ');
  const city = [
    ...new Set(
      [
        part('sublocality_level_1') || part('sublocality'),
        part('locality') || part('postal_town') || part('administrative_area_level_2'),
        part('administrative_area_level_1'),
      ].filter(Boolean),
    ),
  ].join(', ');
  return {
    place_id: expectedId,
    place_name:
      text(record(detail.displayName).text, 200) ||
      text(predictionName, 200) ||
      part('premise') ||
      street ||
      detail.formattedAddress.trim(),
    formatted_address: detail.formattedAddress.trim(),
    latitude: location.latitude,
    longitude: location.longitude,
    street: street || detail.formattedAddress.trim(),
    city,
    state: part('administrative_area_level_1'),
    country: part('country'),
    country_code: component('country')?.short_text || '',
    postal_code: part('postal_code'),
    address_components: components,
    retrieved_at: now.toISOString(),
    ...(Array.isArray(detail.attributions)
      ? {
          attributions: detail.attributions
            .flatMap((value) => {
              const attribution = record(value);
              const provider = text(attribution.provider, 200);
              const uri = text(attribution.providerUri, 2048);
              return provider
                ? [{ provider, ...(/^https?:\/\//.test(uri) ? { provider_uri: uri } : {}) }]
                : [];
            })
            .slice(0, 20),
        }
      : {}),
  };
}
