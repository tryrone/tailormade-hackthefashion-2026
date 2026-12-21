import { type StyleLook } from '@tailormade/core';
import { light as c } from './ui';
export function lookPresentation(look: StyleLook) {
  const peach = /peach/i.test(look.title),
    linen = look.category === 'shirt';
  return {
    tone: peach ? c.peach : linen ? c.mint : look.category === 'accessory' ? c.lime : c.soft,
    color: peach
      ? '#F6B09A'
      : linen
        ? '#AECBBC'
        : look.category === 'accessory'
          ? '#D9DB8A'
          : '#B4A0DF',
    category: (
      {
        dress: 'Occasion wear',
        shirt: 'Everyday favourites',
        trousers: 'Everyday favourites',
        matching_set: 'Weekend plans',
        accessory: 'Accessories',
      } as const
    )[look.category],
  };
}
export { demoStyleWorkspace as sampleStyleWorkspace } from '@tailormade/core';
export function stylistErrorMessage(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (
    e?.code === 'PGRST202' ||
    /schema cache|could not find.*function|style_workspace/i.test(e?.message || '')
  )
    return 'The style studio is unavailable right now. Your existing outfits and measurements are still safe. Please try again shortly.';
  if (/bucket.*not found|storage.*not found/i.test(e?.message || ''))
    return 'Private reference uploads are temporarily unavailable. Your written brief remains here. Please try again shortly.';
  if (/network|fetch|load failed/i.test(e?.message || ''))
    return 'We couldn’t reach the studio. Check your connection and try again.';
  if (e?.code === '42501')
    return 'This style workspace is unavailable for this account. Sign in again or contact the studio.';
  return e?.message || 'We couldn’t load your style space. Please try again.';
}
