import type { EdgeInsets } from 'react-native-safe-area-context';

/** Keep the sheet handle/header below system UI, even in a short landscape window. */
export function sheetSafeAreaLayout(height: number, insets: EdgeInsets) {
  const topInset = insets.top + 12;
  return {
    topInset,
    maxDynamicContentSize: Math.max(1, Math.min(height * 0.88, height - topInset)),
    paddingLeft: insets.left + 18,
    paddingRight: insets.right + 18,
    // The sheet background reaches the bottom edge; only its contents avoid the home indicator.
    paddingBottom: Math.max(insets.bottom, 18) + 12,
  };
}

/** Only the card is inset: a guided tour's highlight stays in measured window coordinates. */
export function tourCardHorizontalLayout(width: number, insets: EdgeInsets) {
  const available = Math.max(1, width - insets.left - insets.right);
  const cardWidth = Math.max(1, Math.min(available - 32, 500));
  return { cardWidth, cardLeft: insets.left + (available - cardWidth) / 2 };
}
