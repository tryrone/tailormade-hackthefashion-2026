import { client } from './client';
import { placeReference } from '../../../packages/core/src/placeLocation';
import { addressDetails, type AddressDetails, type DeliveryAddress } from './addressModel';
export { addressText, type DeliveryAddress } from './addressModel';
export const sampleAddresses: DeliveryAddress[] = [
  {
    id: 'sample',
    label: 'Home',
    recipient: 'Alex',
    phone: '+234 800 000 0000',
    street: '14 Example Street',
    city: 'Yaba, Lagos',
  },
];
export async function loadAddresses() {
  const { data, error } = await client.from('delivery_addresses').select('*').order('created_at');
  if (error) throw error;
  return (data as DeliveryAddress[]).map((row) => ({
    ...row,
    location: placeReference(row.location),
  }));
}
export async function saveAddress(value: Partial<AddressDetails>, id?: string) {
  const address = addressDetails(value);
  const { data, error } = await client.rpc('save_delivery_address', {
    address_id: id || null,
    address_label: address.label,
    recipient_name: address.recipient,
    phone_number: address.phone,
    street_address: address.street,
    city_name: address.city,
    flat_details: address.unit,
    nearby_landmark: address.landmark,
    delivery_instructions: address.instructions,
    // The feature flag controls searching; it must not erase an existing saved pin.
    place: placeReference(address.location),
  });
  if (error) throw error;
  return data as string;
}
