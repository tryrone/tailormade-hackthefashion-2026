/** Personal-stylist identity shared by the real applications; semantic roles, not order states. */
export const brandColors = {
  bg: '#FBFAF7',
  surface: '#FFFFFF',
  ink: '#281D36',
  text: '#281D36',
  muted: '#695C73',
  line: '#E8E3EB',
  accent: '#7041D9',
  accentPressed: '#582EB6',
  soft: '#EEE7FB',
  lavender: '#EEE7FB',
  peach: '#FFE6DC',
  mint: '#DFF1E7',
  lime: '#E5F29A',
  danger: '#A42349',
  success: '#205D44',
  warning: '#86500B',
} as const;
export const designSystem = {
  colors: brandColors,
  radius: { control: 16, card: 24, sheet: 32 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32 },
} as const;
