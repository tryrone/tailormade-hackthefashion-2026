import React from 'react';
import { House, Compass, Ruler, ShoppingBag, WalletCards, UserRound } from 'lucide-react-native';
const icons = {
  index: House,
  discover: Compass,
  measurements: Ruler,
  orders: ShoppingBag,
  earnings: WalletCards,
  account: UserRound,
};
/** Keep the same 1.5px outline in both states; color indicates selection. */
export function NavigationIcon({ route, color }: { route: string; color: string }) {
  const Icon = icons[route as keyof typeof icons] || House;
  return <Icon size={24} strokeWidth={1.5} color={color} fill="none" aria-hidden />;
}
