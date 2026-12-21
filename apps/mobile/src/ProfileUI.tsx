import React from 'react';
import { fonts } from './typography';
import { View } from 'react-native';
import { MotionPressable as Pressable } from './MotionFeedback';
import { router, type Href } from 'expo-router';
import { Icon, type IconName } from './Icon';
import { BackButton, Brand, Txt, light as c } from './ui';
export function ProfileHeader({
  title,
  backLabel = 'Back to account',
  fallback = '/account',
}: {
  title?: string;
  backLabel?: string;
  fallback?: Href;
}) {
  return (
    <View style={{ marginBottom: 20, gap: 12 }}>
      {title ? (
        <>
          <BackButton
            showLabel
            label={backLabel}
            onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
          />
          <Txt
            accessibilityRole="header"
            variant="title"
            style={{ fontFamily: fonts.brand, letterSpacing: -1 }}
          >
            {title}
          </Txt>
        </>
      ) : (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Brand />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View updates"
            onPress={() => router.push('/notifications')}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: c.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="notification" size={18} color={c.ink} />
          </Pressable>
        </View>
      )}
    </View>
  );
}
export function MenuRow({
  title,
  icon,
  onPress,
  description,
  compact = false,
  last = false,
  destructive = false,
}: {
  title: string;
  description?: string;
  compact?: boolean;
  last?: boolean;
  destructive?: boolean;
  icon: IconName;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: compact ? 56 : 68,
        paddingVertical: compact ? 9 : 14,
        paddingHorizontal: 2,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
        backgroundColor: 'transparent',
        opacity: pressed ? 0.75 : 1,
        flexDirection: 'row',
        gap: 11,
        alignItems: 'center',
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          backgroundColor: destructive ? '#FAEAEA' : c.soft,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={18} color={destructive ? c.danger : c.ink} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Txt
          variant="supporting"
          style={{ fontWeight: '700', color: destructive ? c.danger : c.text }}
        >
          {title}
        </Txt>
        {description && (
          <Txt variant="caption" muted>
            {description}
          </Txt>
        )}
      </View>
      <Icon name="next" size={15} color={c.muted} />
    </Pressable>
  );
}
export function MenuGroup({
  children,
  compact = false,
}: {
  children: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <View
      style={{
        overflow: 'hidden',
        marginTop: 0,
        marginBottom: compact ? 0 : 16,
        paddingHorizontal: compact ? 14 : 18,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 24,
      }}
    >
      {children}
    </View>
  );
}
export function TextLink({
  title,
  accessibilityLabel = title,
  onPress,
}: {
  title: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }}
    >
      <Txt variant="supporting" style={{ color: c.accent, fontWeight: '600' }}>
        {title}
      </Txt>
    </Pressable>
  );
}
