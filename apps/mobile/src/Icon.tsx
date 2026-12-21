import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

const names = {
  search: ['search-outline', 'search'],
  heart: ['heart-outline', 'heart'],
  eye: ['eye-outline', 'eye'],
  check: ['checkmark-outline', 'checkmark'],
  image: ['image-outline', 'image'],
  home: ['home-outline', 'home'],
  more: ['ellipsis-horizontal-outline', 'ellipsis-horizontal'],
  refresh: ['refresh-outline', 'refresh'],
  message: ['chatbubble-ellipses-outline', 'chatbubble-ellipses'],
  delivery: ['cube-outline', 'cube'],
  garment: ['shirt-outline', 'shirt'],
  clock: ['time-outline', 'time'],
  expandPhoto: ['expand-outline', 'expand'],
  calendar: ['calendar-outline', 'calendar'],
  close: ['close-outline', 'close'],
  next: ['chevron-forward-outline', 'chevron-forward'],
  pin: ['location-outline', 'location'],
  shield: ['shield-checkmark-outline', 'shield-checkmark'],
  help: ['help-circle-outline', 'help-circle'],
  maker: ['cut-outline', 'cut'],
  earnings: ['wallet-outline', 'wallet'],
  fit: ['body-outline', 'body'],
  orders: ['bag-handle-outline', 'bag-handle'],
  account: ['person-outline', 'person'],
  notification: ['notifications-outline', 'notifications'],
  forward: ['arrow-forward-outline', 'arrow-forward'],
  back: ['chevron-back-outline', 'chevron-back'],
  signout: ['log-out-outline', 'log-out'],
  switchAccount: ['swap-horizontal-outline', 'swap-horizontal'],
  external: ['arrow-up-right-box-outline', 'arrow-up-right-box'],
  expand: ['chevron-down-outline', 'chevron-down'],
  collapse: ['chevron-up-outline', 'chevron-up'],
} as const;
export type IconName = keyof typeof names;

/** Decorative icons: the parent control provides the accessible name. */
export function Icon({
  name,
  filled = false,
  size = 22,
  color,
}: {
  name: IconName;
  filled?: boolean;
  size?: number;
  color: string;
}) {
  return (
    <Ionicons
      name={names[name][filled ? 1 : 0]}
      size={size}
      color={color}
      allowFontScaling={false}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
