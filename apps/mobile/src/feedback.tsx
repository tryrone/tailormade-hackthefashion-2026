import { brandColors } from '@tailormade/core';
import React from 'react';
import { AccessibilityInfo, Pressable, Text, View } from 'react-native';
import Toast, { type ToastConfig, type ToastConfigParams } from 'react-native-toast-message';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, typeScale } from './typography';

export type FeedbackKind = 'success' | 'error' | 'notification';
const tones = {
  success: { color: '#35634C', symbol: '✓', label: 'Completed' },
  error: { color: brandColors.danger, symbol: '!', label: 'Action needed' },
  notification: { color: brandColors.accent, symbol: '●', label: 'New update' },
};
function FeedbackCard({
  kind,
  isVisible,
  text1,
  text2,
  onPress,
}: ToastConfigParams<unknown> & { kind: FeedbackKind }) {
  const tone = tones[kind];
  return (
    <View
      // Keep the card measurable for the toast slide animation, but never expose its
      // hidden placeholder or old message to screen readers and keyboard navigation.
      accessibilityElementsHidden={!isVisible}
      importantForAccessibility={isVisible ? 'auto' : 'no-hide-descendants'}
      aria-hidden={!isVisible}
      style={{
        width: '92%',
        maxWidth: 500,
        flexDirection: 'row',
        backgroundColor: brandColors.surface,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: brandColors.line,
        shadowColor: brandColors.ink,
        shadowOpacity: 0.08,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 8,
      }}
    >
      <Pressable
        disabled={!isVisible}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[text1, text2].filter(Boolean).join('. ')}
        style={{ flex: 1, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <View
          style={{
            backgroundColor: tone.color,
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text accessible={false} style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}>
            {tone.symbol}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text
            style={{
              fontFamily: fonts.body,
              ...typeScale.supporting,
              fontWeight: '600',
              color: brandColors.ink,
            }}
          >
            {text1 || tone.label}
          </Text>
          {!!text2 && (
            <Text
              style={{ fontFamily: fonts.body, ...typeScale.supporting, color: brandColors.muted }}
            >
              {text2}
            </Text>
          )}
        </View>
      </Pressable>
      <Pressable
        disabled={!isVisible}
        onPress={() => Toast.hide()}
        accessibilityRole="button"
        accessibilityLabel="Dismiss message"
        style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ color: brandColors.muted, fontSize: 22 }}>×</Text>
      </Pressable>
    </View>
  );
}
const config: ToastConfig = Object.fromEntries(
  (Object.keys(tones) as FeedbackKind[]).map((kind) => [
    kind,
    (props: ToastConfigParams<unknown>) => <FeedbackCard {...props} kind={kind} />,
  ]),
);
let feedbackVersion = 0;

/** Success feedback follows a confirmed outcome. Errors can also report local validation. */
export function showFeedback(
  kind: FeedbackKind,
  message: string,
  detail?: string,
  onPress?: () => void,
) {
  if (!message.trim()) return;
  const version = ++feedbackVersion;
  const dismiss = () => {
    if (version === feedbackVersion) Toast.hide();
  };
  AccessibilityInfo.announceForAccessibility([message, detail].filter(Boolean).join('. '));
  Toast.show({
    type: kind,
    text1: message,
    text2: detail,
    visibilityTime: kind === 'success' ? 4500 : 7000,
    onPress: () => {
      dismiss();
      onPress?.();
    },
  });
  return dismiss;
}
export function FeedbackHost() {
  const insets = useSafeAreaInsets();
  return <Toast config={config} topOffset={insets.top + 12} keyboardOffset={20} />;
}
