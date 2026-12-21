import { Platform, StyleSheet, type TextStyle, type StyleProp } from 'react-native';
/** Logical design sizes. React Native applies the user's text scale separately. */
export const typeScale = {
  caption: { fontSize: 12, lineHeight: 16 },
  supporting: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 14, lineHeight: 20 },
  button: { fontSize: 15, lineHeight: 21 },
  body: { fontSize: 15, lineHeight: 22 },
  input: { fontSize: 16, lineHeight: 22 },
  section: { fontSize: 20, lineHeight: 26 },
  title: { fontSize: 28, lineHeight: 33 },
  hero: { fontSize: 28, lineHeight: 34 },
} as const;
export type TextVariant = keyof typeof typeScale;
export const fonts = {
  body: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  display: 'Manrope_800ExtraBold',
  displayMedium: 'Manrope_500Medium',
  brand: 'Manrope_800ExtraBold',
  italic: 'Manrope_800ExtraBold',
};
export function textStyle(style: StyleProp<TextStyle>, serif = false): TextStyle {
  const flat = StyleSheet.flatten(style) || {};
  const weight = Number(flat.fontWeight) || 400;
  return {
    ...flat,
    fontFamily:
      flat.fontFamily ||
      (serif
        ? fonts.italic
        : weight >= 700
          ? fonts.bold
          : weight >= 600
            ? fonts.semibold
            : weight >= 500
              ? fonts.medium
              : fonts.body),
    fontWeight: 'normal',
    ...(serif ? { fontStyle: 'normal' as const } : {}),
  };
}
