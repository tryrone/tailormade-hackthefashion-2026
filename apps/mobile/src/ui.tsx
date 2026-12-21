import { LiquidRefreshScrollView } from './LiquidRefreshScrollView';
import { useScrollToTop } from '@react-navigation/native';
import { useMotionPreference } from './useMotionPreference';
import { useTaskNavigation } from './TaskNavigation';
import { brandColors } from '@tailormade/core';
import { MotionPressable, StageMotion } from './MotionFeedback';
import { showFeedback } from './feedback';
import { submissionLoading } from './submissionLoading';
import { activity } from './activity';
import { statusColors } from './statusColors';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Sheet, SheetContext } from './Sheet';
import { TabContentContext } from './TabContentContext';
import { HeaderShownContext } from '@react-navigation/elements';
import { typeScale, type TextVariant, fonts, textStyle } from './typography';
import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Platform,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { Icon, type IconName } from './Icon';
import { BrandMark } from './BrandMark';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
export const light = brandColors;
// The approved identity is light-only, independent of the system appearance.
export const usePalette = () => light;
export function Page({
  children,
  editorial = false,
  task = false,
  refreshing = false,
  onRefresh,
  liquidRefresh = false,
  refreshError = false,
  footer,
  resetKey,
}: {
  children: React.ReactNode;
  editorial?: boolean;
  task?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void | Promise<void>;
  liquidRefresh?: boolean;
  refreshError?: boolean;
  footer?: React.ReactNode;
  resetKey?: string | number;
}) {
  useTaskNavigation(task);
  const c = usePalette();
  const scroll = useRef<ScrollView>(null);
  const reducedMotion = useMotionPreference();
  const { fontScale } = useWindowDimensions();
  const scrollTarget = useRef({ scrollToTop: () => {} });
  scrollTarget.current.scrollToTop = () =>
    scroll.current?.scrollTo({ y: 0, animated: !reducedMotion });
  useScrollToTop(scrollTarget);
  useEffect(() => {
    if (resetKey !== undefined) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [resetKey]);
  const headerShown = useContext(HeaderShownContext);
  const inTab = useContext(TabContentContext);
  const insets = useSafeAreaInsets();
  const scrollProps = {
    testID: 'page-scroll',
    keyboardShouldPersistTaps: 'handled' as const,
    contentContainerStyle: {
      paddingHorizontal: 22,
      paddingTop: 20,
      paddingBottom:
        inTab && !task ? Math.max(110, 58 + 32 * fontScale) + insets.bottom : 28 + insets.bottom,
      gap: editorial ? 0 : 12,
      width: '100%' as const,
      maxWidth: 450,
      alignSelf: 'center' as const,
    },
  };
  const content = (
    <StageMotion stage={resetKey} gap={editorial ? 0 : 12}>
      {liquidRefresh && refreshError && (
        <Notice error>
          Couldn’t refresh. Your saved content is still here. Pull down to try again.
        </Notice>
      )}
      {children}
    </StageMotion>
  );
  return (
    <SafeAreaView
      collapsable={Platform.OS === 'web' ? undefined : false}
      edges={headerShown ? ['left', 'right'] : ['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      <KeyboardAvoidingView
        collapsable={Platform.OS === 'web' ? undefined : false}
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {liquidRefresh && onRefresh ? (
          <LiquidRefreshScrollView {...scrollProps} ref={scroll} onRefresh={onRefresh}>
            {content}
          </LiquidRefreshScrollView>
        ) : (
          <ScrollView
            {...scrollProps}
            ref={scroll}
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={c.accent}
                />
              ) : undefined
            }
          >
            {content}
          </ScrollView>
        )}
        {footer && (
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 10,
              paddingBottom: Math.max(insets.bottom, 12),
              borderTopWidth: 1,
              borderColor: c.line,
              backgroundColor: c.bg,
              width: '100%',
              maxWidth: 450,
              alignSelf: 'center',
            }}
          >
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Txt({
  children,
  muted = false,
  variant = 'body',
  size,
  serif = false,
  style,
  ...textProps
}: {
  children: React.ReactNode;
  muted?: boolean;
  size?: number;
  variant?: TextVariant;
  serif?: boolean;
  style?: object;
} & Pick<TextProps, 'accessibilityRole' | 'accessibilityLiveRegion' | 'accessible'>) {
  const c = usePalette();
  // Remount native text when Dynamic Type changes so Fabric remeasures its layout.
  const { fontScale } = useWindowDimensions();
  const flat = StyleSheet.flatten(style) || {};
  const metrics =
    size === undefined
      ? typeScale[variant]
      : { fontSize: Math.max(12, size), lineHeight: Math.ceil(Math.max(12, size) * 1.4) };
  const base = {
    color: muted ? c.muted : c.text,
    ...metrics,
    ...(['section', 'title', 'hero'].includes(variant) ? { fontFamily: fonts.brand } : {}),
    ...flat,
  };
  return (
    <Text
      key={fontScale}
      {...textProps}
      allowFontScaling
      maxFontSizeMultiplier={0}
      style={textStyle(base, serif)}
    >
      {children}
    </Text>
  );
}
export const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <Txt
    variant="caption"
    style={{ letterSpacing: 2, fontWeight: '700', textTransform: 'uppercase' }}
  >
    {children}
  </Txt>
);
export function Heading({ children, italic }: { children: React.ReactNode; italic?: string }) {
  return (
    <Txt
      accessibilityRole="header"
      variant="hero"
      style={{ fontFamily: fonts.brand, letterSpacing: -1, marginBottom: 12 }}
    >
      {children}
      {italic ? ` ${italic}` : ''}
    </Txt>
  );
}
/** Compact headings for app tasks; editorial Heading stays available for brand screens. */
export function PageTitle({ children }: { children: React.ReactNode }) {
  return (
    <Txt
      accessibilityRole="header"
      variant="title"
      style={{ fontFamily: fonts.display, letterSpacing: -0.4, marginBottom: 12 }}
    >
      {children}
    </Txt>
  );
}
export function Card({ children }: { children: React.ReactNode }) {
  const c = usePalette();
  return (
    <View
      style={{
        padding: 18,
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 24,
        backgroundColor: c.surface,
        gap: 12,
      }}
    >
      {children}
    </View>
  );
}
export function Button({
  title,
  onPress,
  secondary = false,
  tone = 'accent',
  icon,
  disabled = false,
}: {
  title: string;
  onPress: () => void | Promise<void>;
  secondary?: boolean;
  tone?: 'accent' | 'ink' | 'danger';
  icon?: IconName;
  disabled?: boolean;
}) {
  const c = usePalette(),
    [busy, setBusy] = useState(false);
  const leading = icon === 'back';
  const fill = tone === 'ink' ? c.ink : tone === 'danger' ? c.danger : c.accent;
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={async () => {
        setBusy(true);
        try {
          await onPress();
        } finally {
          setBusy(false);
        }
      }}
      style={({ pressed }) => ({
        backgroundColor: secondary ? c.surface : fill,
        borderWidth: 1,
        borderColor: secondary ? c.line : fill,
        borderRadius: 16,
        paddingHorizontal: 15,
        paddingVertical: 14,
        minHeight: 48,
        justifyContent: 'center',
        alignItems: 'stretch',
        opacity: disabled || busy ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator color={secondary ? c.text : c.bg} />
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          {leading && (
            <View testID="button-leading-icon" aria-hidden>
              <Icon name="back" size={20} color={secondary ? c.text : c.bg} />
            </View>
          )}
          <Txt
            variant="button"
            style={{ flex: 1, fontFamily: fonts.semibold, color: secondary ? c.text : c.bg }}
          >
            {title}
          </Txt>
          {!leading && (
            <Icon name={icon || 'forward'} size={17} color={secondary ? c.text : c.bg} />
          )}
        </View>
      )}
    </MotionPressable>
  );
}
/** One compact navigation control. Back actions always lead with the chevron. */
export function BackButton({
  label = 'Back',
  showLabel = false,
  accent = false,
  disabled = false,
  onPress,
}: {
  label?: string;
  showLabel?: boolean;
  accent?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 48,
        minHeight: 48,
        paddingHorizontal: showLabel ? 0 : 12,
        paddingVertical: 10,
        borderRadius: 24,
        borderWidth: showLabel ? 0 : 1,
        borderColor: accent ? brandColors.line : light.line,
        backgroundColor: showLabel ? 'transparent' : accent ? brandColors.soft : light.surface,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'flex-start',
        flexShrink: showLabel ? 1 : 0,
        gap: 8,
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      <View aria-hidden testID="navigation-back-icon">
        <Icon name="back" size={22} color={accent ? light.accent : light.ink} />
      </View>
      {showLabel && (
        <Txt variant="button" style={{ fontFamily: fonts.semibold, flexShrink: 1 }}>
          {label}
        </Txt>
      )}
    </MotionPressable>
  );
}
function fieldPlaceholder(label: string) {
  const l = label.toLowerCase();
  if (l.includes('budget') || l.includes('cost') || l.includes('price')) return 'e.g. 45,000';
  if (l.includes('email')) return 'you@example.com';
  if (l.includes('phone')) return 'e.g. 0801 234 5678';
  if (l.includes('name')) return l.includes('studio') ? 'e.g. Ade Studio' : 'e.g. Alex Adebayo';
  if (l.includes('address')) return 'House number, street and area';
  if (l.includes('colour')) return 'e.g. Olive green';
  if (l.includes('fabric')) return 'e.g. Midweight cotton, olive swatch';
  if (l.includes('search')) return 'Search looks, garments or occasions';
  if (l.includes('fit')) return 'e.g. Relaxed through the shoulders';
  if (l.includes('cut')) return 'e.g. Straight hem, open collar';
  if (l.includes('reference')) return 'e.g. The collar shape and relaxed silhouette';
  if (l.includes('area')) return 'e.g. Yaba, Lagos';
  if (l.includes('password')) return 'Enter your password';
  return `Enter ${label.replace(/\s*\([^)]*\)/g, '').toLowerCase()}`;
}
export function Field({
  label,
  hint,
  ...props
}: TextInputProps & { label: string; hint?: string }) {
  const c = usePalette();
  const [focused, setFocused] = useState(false);
  const inSheet = useContext(SheetContext);
  const Input = inSheet && Platform.OS !== 'web' ? BottomSheetTextInput : TextInput;
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label" style={{ fontWeight: '600' }}>
        {label}
      </Txt>
      <Input
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...props}
        onFocus={(event) => {
          setFocused(true);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          props.onBlur?.(event);
        }}
        allowFontScaling
        maxFontSizeMultiplier={0}
        placeholder={props.placeholder ?? fieldPlaceholder(label)}
        style={[
          {
            backgroundColor: c.surface,
            color: c.text,
            borderWidth: 1,
            borderColor: focused ? c.accent : c.line,
            borderRadius: 14,
            padding: 14,
            ...typeScale.input,
            fontFamily: fonts.body,
            minHeight: 50,
          },
          props.style,
        ]}
      />
      {Boolean(hint) && (
        <Txt variant="caption" muted>
          {hint}
        </Txt>
      )}
    </View>
  );
}
export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  format = (option: T) => option.replaceAll('_', ' '),
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  disabled?: boolean;
  format?: (option: T) => string;
}) {
  const c = usePalette();
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="supporting" style={{ fontWeight: '600' }}>
        {label}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((option) => (
          <MotionPressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${format(option)}`}
            accessibilityState={{ checked: option === value, disabled }}
            disabled={disabled}
            aria-checked={option === value}
            onPress={() => onChange(option)}
            style={({ pressed }) => ({
              padding: 12,
              minHeight: 44,
              borderRadius: 24,
              backgroundColor: option === value ? c.ink : c.surface,
              borderWidth: 1,
              borderColor: option === value ? c.ink : c.line,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              opacity: disabled ? 0.6 : pressed ? 0.7 : 1,
            })}
          >
            <Text
              style={{
                fontFamily: fonts.body,
                color: option === value ? c.bg : c.text,
                fontWeight: option === value ? '600' : '400',
                textTransform: 'capitalize',
              }}
            >
              {format(option)}
            </Text>
            {option === value && (
              <Text accessible={false} style={{ color: c.bg, fontSize: 13 }}>
                ✓
              </Text>
            )}
          </MotionPressable>
        ))}
      </View>
    </View>
  );
}
export function Notice({
  children,
  error = false,
  tone = 'info',
}: {
  children: React.ReactNode;
  error?: boolean;
  tone?: 'info' | 'success' | 'warning' | 'error';
}) {
  const styles = {
    info: { bg: brandColors.soft, ink: brandColors.ink, symbol: 'i' },
    success: { bg: '#E8F0EA', ink: '#28513A', symbol: '✓' },
    warning: { bg: '#FBF0DC', ink: '#795318', symbol: '!' },
    error: { bg: '#FAEAEA', ink: '#92292D', symbol: '!' },
  }[error ? 'error' : tone];
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        padding: 14,
        borderRadius: 16,
        backgroundColor: styles.bg,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
      }}
    >
      <Txt
        accessible={false}
        variant="supporting"
        style={{ color: styles.ink, fontWeight: '700', width: 18 }}
      >
        {styles.symbol}
      </Txt>
      <Txt variant="supporting" style={{ flex: 1, color: styles.ink }}>
        {children}
      </Txt>
    </View>
  );
}
export function Status({ value }: { value: string }) {
  const c = usePalette();
  const tone = statusColors(value);
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        flexShrink: 1,
        backgroundColor: tone.background,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 24,
      }}
    >
      <Txt
        variant="caption"
        style={{ color: tone.text, fontWeight: '600', textTransform: 'capitalize' }}
      >
        {value.replaceAll('_', ' ')}
      </Txt>
    </View>
  );
}
export function useAction() {
  const inFlight = useRef(false);
  const [message, setMessage] = useState(''),
    [failed, setFailed] = useState(false);
  return {
    message,
    failed,
    run: async (fn: () => Promise<unknown>, success = 'Saved.', loadingLabel?: string) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setMessage('');
      try {
        await activity.run(() => (loadingLabel ? submissionLoading.run(loadingLabel, fn) : fn()));
        setFailed(false);
        setMessage(success);
        showFeedback('success', success);
      } catch (e) {
        setFailed(true);
        const errorMessage =
          e instanceof Error
            ? e.message
            : typeof e === 'object' && e && 'message' in e
              ? String(e.message)
              : String(e);
        setMessage(errorMessage);
        showFeedback(
          'error',
          'Could not complete this action',
          'Review the details on this screen and try again.',
        );
      } finally {
        inFlight.current = false;
      }
    },
  };
}

/** Wordmark artwork has a fixed optical size; app copy still follows Dynamic Type. */
export function Brand({ studio = false }: { studio?: boolean }) {
  const c = usePalette();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={studio ? 'TailorMade Studio' : 'TailorMade'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 }}
    >
      <BrandMark />
      <Text
        accessible={false}
        allowFontScaling={false}
        numberOfLines={1}
        style={{
          fontFamily: fonts.brand,
          fontSize: 18,
          lineHeight: 24,
          letterSpacing: -1.1,
          color: c.ink,
        }}
      >
        tailor
        <Text allowFontScaling={false} style={{ color: c.ink }}>
          made
        </Text>
      </Text>
      {studio && (
        <Text
          accessible={false}
          allowFontScaling={false}
          numberOfLines={1}
          style={{ fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: c.muted }}
        >
          / studio
        </Text>
      )}
    </View>
  );
}
export function Disclosure({
  title,
  children,
  menu = false,
  expanded,
  onExpandedChange,
}: {
  title: string;
  children: React.ReactNode;
  menu?: boolean;
  expanded?: boolean;
  onExpandedChange?: (value: boolean) => void;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = expanded ?? localOpen;
  const setOpen = (value: boolean) => {
    setLocalOpen(value);
    onExpandedChange?.(value);
  };
  const c = usePalette();
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderRadius: menu ? 0 : 16,
        borderWidth: menu ? 0 : 1,
        borderBottomWidth: 1,
        borderColor: c.line,
        overflow: 'hidden',
      }}
    >
      <MotionPressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={{
          minHeight: menu ? 52 : 56,
          padding: menu ? 13 : 16,
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <Txt variant={menu ? 'supporting' : 'button'} style={{ fontWeight: menu ? '400' : '600' }}>
          {title}
        </Txt>
        <Icon name={open ? 'collapse' : 'expand'} color={c.muted} size={20} />
      </MotionPressable>
      <Sheet open={open} title={title} onClose={() => setOpen(false)}>
        {children}
        <Button title="Done" onPress={() => setOpen(false)} />
      </Sheet>
    </View>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
}) {
  const c = usePalette();
  return (
    <View
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        padding: 3,
        borderRadius: 9,
        backgroundColor: c.soft,
        alignSelf: 'flex-start',
      }}
    >
      {options.map((option) => (
        <MotionPressable
          key={option}
          accessibilityRole="radio"
          accessibilityLabel={`${label}: ${option}`}
          accessibilityState={{ checked: option === value }}
          aria-checked={option === value}
          onPress={() => onChange(option)}
          style={{
            minWidth: 44,
            minHeight: 44,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 10,
            borderRadius: 7,
            backgroundColor: option === value ? c.ink : 'transparent',
          }}
        >
          <Txt
            variant="caption"
            style={{
              color: option === value ? c.bg : c.text,
              fontWeight: option === value ? '600' : '400',
            }}
          >
            {option}
          </Txt>
        </MotionPressable>
      ))}
    </View>
  );
}
export function PreviewNote({ role }: { role: string }) {
  return (
    <Txt muted variant="caption" style={{ marginTop: 24 }}>
      Sample {role} preview · fictional data · saving and payments disabled
    </Txt>
  );
}
