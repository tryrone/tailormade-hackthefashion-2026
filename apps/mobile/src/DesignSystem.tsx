import React from 'react';
import { View } from 'react-native';
import { MotionPressable } from './MotionFeedback';
import { StylistArt } from './StylistArt';
import { Icon, type IconName } from './Icon';
import { Txt, Button, light as c } from './ui';
import { fonts } from './typography';
export type SurfaceTone = 'soft' | 'mint' | 'peach' | 'lime' | 'surface';
export function ScreenHeading({
  title,
  eyebrow,
  subtitle,
}: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
}) {
  return (
    <View style={{ gap: 8, marginBottom: 22 }}>
      {!!eyebrow && (
        <Txt
          variant="caption"
          muted
          style={{ fontSize: 10, lineHeight: 15, letterSpacing: 1.3, fontWeight: '700' }}
        >
          {eyebrow.toUpperCase()}
        </Txt>
      )}
      <Txt
        accessibilityRole="header"
        style={{ fontFamily: fonts.brand, fontSize: 28, lineHeight: 33, letterSpacing: -1 }}
      >
        {title}
      </Txt>
      {!!subtitle && (
        <Txt muted variant="supporting">
          {subtitle}
        </Txt>
      )}
    </View>
  );
}
export function TaskSection({
  title,
  children,
  tone = 'surface',
}: {
  title?: string;
  children: React.ReactNode;
  tone?: SurfaceTone;
}) {
  return (
    <View
      style={{
        backgroundColor: c[tone],
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 24,
        padding: 18,
        gap: 16,
        marginVertical: 8,
      }}
    >
      {!!title && (
        <Txt variant="section" style={{ fontFamily: fonts.brand, fontSize: 17, lineHeight: 23 }}>
          {title}
        </Txt>
      )}
      {children}
    </View>
  );
}
export function SectionHeading({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        justifyContent: 'space-between',
        marginTop: 24,
        marginBottom: 14,
      }}
    >
      <Txt
        variant="section"
        style={{ fontFamily: fonts.brand, flex: 1, fontSize: 19, lineHeight: 25 }}
      >
        {title}
      </Txt>
      {!!action && onPress && (
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={action}
          onPress={onPress}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Txt variant="caption" style={{ color: c.accent, fontWeight: '700' }}>
            {action} →
          </Txt>
        </MotionPressable>
      )}
    </View>
  );
}
export function Shortcut({
  title,
  detail,
  icon,
  tone = 'soft',
  onPress,
}: {
  title: string;
  detail: string;
  icon: IconName;
  tone?: SurfaceTone;
  onPress: () => void;
}) {
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: 118,
        backgroundColor: c[tone],
        borderRadius: 20,
        padding: 16,
        gap: 7,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Icon name={icon} size={20} color={c.ink} />
      <Txt variant="supporting" style={{ fontWeight: '700' }}>
        {title}
      </Txt>
      <Txt variant="caption" muted style={{ fontSize: 11, lineHeight: 17 }}>
        {detail}
      </Txt>
    </MotionPressable>
  );
}
export function ArtBanner({
  title,
  detail,
  eyebrow,
  pose = 'stylist',
  tone = 'soft',
  action,
  onPress,
}: {
  title: string;
  detail?: string;
  eyebrow?: string;
  pose?: 'stylist' | 'fit' | 'maker';
  tone?: SurfaceTone;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View
      style={{
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: c[tone],
        borderRadius: 26,
        minHeight: pose === 'fit' ? 190 : 210,
        padding: 22,
        marginVertical: 16,
        justifyContent: 'center',
      }}
    >
      <View
        pointerEvents="none"
        style={{ position: 'absolute', right: -6, bottom: 0, width: '42%', height: '96%' }}
      >
        <StylistArt pose={pose} decorative />
      </View>
      <View style={{ width: '64%', gap: 10 }}>
        {!!eyebrow && (
          <Txt
            variant="caption"
            style={{ fontSize: 9, lineHeight: 14, letterSpacing: 1.1, fontWeight: '700' }}
          >
            {eyebrow.toUpperCase()}
          </Txt>
        )}
        <Txt style={{ fontFamily: fonts.brand, fontSize: 25, lineHeight: 29, letterSpacing: -0.7 }}>
          {title}
        </Txt>
        {!!detail && (
          <Txt variant="caption" muted>
            {detail}
          </Txt>
        )}
        {!!action && onPress && <Button tone="ink" title={action} onPress={onPress} />}
      </View>
    </View>
  );
}
export function CompactIdentity({
  name,
  email,
  badge,
  onEdit,
}: {
  name: string;
  email?: string;
  badge?: string;
  onEdit?: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        marginVertical: 12,
        marginBottom: 24,
      }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          borderWidth: 3,
          borderColor: c.surface,
          backgroundColor: c.soft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Txt style={{ fontFamily: fonts.brand, fontSize: 23, lineHeight: 30 }}>
          {name.slice(0, 1).toUpperCase()}
        </Txt>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Txt style={{ fontFamily: fonts.brand, fontSize: 19, lineHeight: 25 }}>{name}</Txt>
        {!!email && (
          <Txt variant="caption" muted style={{ fontSize: 11, lineHeight: 17 }}>
            {email}
          </Txt>
        )}
        {onEdit && (
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            onPress={onEdit}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Txt variant="caption" style={{ color: c.accent, fontWeight: '700' }}>
              Edit profile →
            </Txt>
          </MotionPressable>
        )}
      </View>
      {!!badge && (
        <View
          style={{
            backgroundColor: c.mint,
            paddingHorizontal: 9,
            paddingVertical: 6,
            borderRadius: 20,
          }}
        >
          <Txt variant="caption" style={{ fontSize: 9, lineHeight: 14, fontWeight: '700' }}>
            {badge}
          </Txt>
        </View>
      )}
    </View>
  );
}
export function SegmentedLinks<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        backgroundColor: c.soft,
        padding: 4,
        borderRadius: 16,
        gap: 4,
        marginVertical: 12,
      }}
    >
      {options.map((o) => (
        <MotionPressable
          key={o.value}
          accessibilityRole="radio"
          accessibilityLabel={o.label}
          accessibilityState={{ checked: o.value === value }}
          aria-checked={o.value === value}
          onPress={() => onChange(o.value)}
          style={{
            flex: 1,
            minHeight: 44,
            backgroundColor: o.value === value ? c.surface : 'transparent',
            borderRadius: 12,
            justifyContent: 'center',
            alignItems: 'center',
            padding: 8,
          }}
        >
          <Txt variant="supporting" style={{ fontWeight: '700', fontSize: 13, lineHeight: 19 }}>
            {o.label}
          </Txt>
        </MotionPressable>
      ))}
    </View>
  );
}
export function EmptyArtwork({
  title,
  detail,
  pose = 'stylist',
  action,
  onPress,
}: {
  title: string;
  detail: string;
  pose?: 'stylist' | 'fit' | 'maker';
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={{ paddingVertical: 24, gap: 14, alignItems: 'center' }}>
      <View style={{ height: 200, width: '100%' }}>
        <StylistArt pose={pose} decorative />
      </View>
      <Txt
        accessibilityRole="header"
        variant="section"
        style={{ fontFamily: fonts.brand, textAlign: 'center' }}
      >
        {title}
      </Txt>
      <Txt muted variant="supporting" style={{ textAlign: 'center' }}>
        {detail}
      </Txt>
      {!!action && onPress && <Button tone="ink" title={action} onPress={onPress} />}
    </View>
  );
}
