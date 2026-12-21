import { hasGoogleDetails } from '../../../packages/core/src/placePersistence';
// Shared by the editor and request snapshots. Extra delivery details never change a place pin.
import { placeReference, type PlaceReference } from '../../../packages/core/src/placeLocation';
export type { PlaceLocation } from '../../../packages/core/src/placeLocation';
export type AddressDetails = {
  label: string;
  recipient: string;
  phone: string;
  street: string;
  city: string;
  unit: string;
  landmark: string;
  instructions: string;
  location: PlaceReference | null;
};
export type DeliveryAddress = Omit<
  AddressDetails,
  'unit' | 'landmark' | 'instructions' | 'location'
> & {
  id: string;
  unit?: string;
  landmark?: string;
  instructions?: string;
  location?: PlaceReference | null;
};
export const emptyAddress: AddressDetails = {
  label: 'Home',
  recipient: '',
  phone: '',
  street: '',
  city: '',
  unit: '',
  landmark: '',
  instructions: '',
  location: null,
};
export function addressDetails(address: Partial<AddressDetails>): AddressDetails {
  return {
    ...emptyAddress,
    ...address,
    ...(hasGoogleDetails(address.location) ? { street: '', city: '' } : {}),
    location: placeReference(address.location),
  };
}
export function selectPlace(address: AddressDetails, place: PlaceReference): AddressDetails {
  return {
    ...address,
    location: placeReference(place),
    street: '',
    city: '',
    unit: '',
    landmark: '',
    instructions: '',
  };
}
export function editAddress(
  address: AddressDetails,
  key: keyof Omit<AddressDetails, 'location'>,
  value: string,
  keepPlace = false,
): AddressDetails {
  // Initial independent address entry preserves the selected area; later changes clear it.
  const movesPlace =
    (key === 'street' && !!address.street.trim()) || (key === 'city' && !!address.city.trim());
  return {
    ...address,
    [key]: value,
    location: !keepPlace && movesPlace && value !== address[key] ? null : address.location,
  };
}
export function addressProblem(address: AddressDetails): string | null {
  if (
    address.location &&
    placeReference(address.location) &&
    !address.street.trim() &&
    !address.city.trim()
  )
    return address.label.trim() && address.label.length <= 40
      ? null
      : 'Choose an address label (up to 40 characters).';
  if (!address.street.trim() || address.street.trim().length < 5)
    return 'Enter a street and building address.';
  if (address.street.trim().length > 300) return 'Keep the street address within 300 characters.';
  if (address.city.trim().length < 2 || address.city.trim().length > 120)
    return 'Enter your area and city (2–120 characters).';
  if (address.recipient.trim().length < 2 || address.recipient.trim().length > 120)
    return 'Enter the recipient’s name (2–120 characters).';
  const phone = address.phone.replace(/[\s()+.-]/g, '');
  if (!/^\d{7,15}$/.test(phone) || address.phone.trim().length > 30)
    return 'Enter a valid phone number, including the country code if needed.';
  if (!address.label.trim() || address.label.trim().length > 40)
    return 'Choose an address label (up to 40 characters).';
  if (
    address.unit.length > 120 ||
    address.landmark.length > 200 ||
    address.instructions.length > 500
  )
    return 'Shorten the flat, landmark or delivery instructions.';
  return null;
}
export const addressText = (address: Omit<DeliveryAddress, 'id'>) =>
  [
    [address.recipient.trim(), address.phone.trim()].filter(Boolean).join(', '),
    address.location && !address.street.trim() && !address.city.trim()
      ? 'Selected Google location'
      : [address.unit?.trim(), address.street.trim(), address.city.trim()]
          .filter(Boolean)
          .join(', '),
    address.landmark?.trim() && `Landmark: ${address.landmark.trim()}`,
    address.instructions?.trim() && `Instructions: ${address.instructions.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');
