import { brandColors } from '@tailormade/core';
import React, { createContext, useEffect, useRef, useId, useCallback } from 'react';
import {
  AccessibilityInfo,
  Platform,
  BackHandler,
  Keyboard,
  findNodeHandle,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  useBottomSheetTimingConfigs,
} from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Easing, ReduceMotion } from 'react-native-reanimated';
import { motion } from './motion';
import { useMotionPreference } from './useMotionPreference';
import { sheetSafeAreaLayout } from './safeAreaLayout';
import { textStyle, fonts, typeScale } from './typography';
import { Icon } from './Icon';
export const SheetContext = createContext(false);
export const SheetScrollContext = createContext<() => void>(() => {});
/** One presentation surface for selections, confirmations and guidance on both platforms. */
export function Sheet({
  open,
  title,
  onClose,
  children,
  dismissible = true,
  resetKey,
  snapPoints,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  dismissible?: boolean;
  resetKey?: string;
  snapPoints?: (number | string)[];
}) {
  const scroll = useRef<React.ElementRef<typeof BottomSheetScrollView>>(null);
  const resetScroll = useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []);
  const ref = useRef<BottomSheetModal>(null),
    heading = useRef<Text>(null);
  const { height, fontScale } = useWindowDimensions(),
    insets = useSafeAreaInsets();
  const reduced = useMotionPreference();
  const animationConfigs = useBottomSheetTimingConfigs({
    duration: motion.sheet,
    easing: Easing.bezier(0.18, 1.08, 0.25, 1),
    reduceMotion: reduced ? ReduceMotion.Always : ReduceMotion.System,
  });
  const layout = sheetSafeAreaLayout(height, insets);
  const dialogId = useId();
  const wasOpen = useRef(false);
  const closing = useRef(false);
  const reopenRequested = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  useEffect(resetScroll, [resetKey, resetScroll]);
  const dismiss = () => {
    if (!dismissibleRef.current || closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    ref.current?.dismiss();
  };
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        document
          .getElementById(dialogId)
          ?.querySelectorAll<HTMLElement>(
            'button, input, textarea, [tabindex="0"], [role="button"], [role="radio"]',
          ) || [],
      ).filter(
        (node) => node.getAttribute('aria-disabled') !== 'true' && node.offsetParent !== null,
      );
    const timer = setTimeout(() => focusable()[0]?.focus(), 400);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss();
      }
      if (event.key === 'Tab') {
        const nodes = focusable();
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (!first) return;
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            !nodes.includes(document.activeElement as HTMLElement))
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last ||
            !nodes.includes(document.activeElement as HTMLElement))
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', keydown, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', keydown, true);
      if (previous?.isConnected) previous.focus();
    };
  }, [open, dialogId]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (open) {
      // A quick return must wait for the previous dismissal to finish.
      // Otherwise its late onDismiss would close the newly opened task.
      if (closing.current) reopenRequested.current = true;
      else ref.current?.present();
    } else {
      reopenRequested.current = false;
      if (wasOpen.current) dismiss();
    }
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    if (!open || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismiss();
      return true;
    });
    return () => sub.remove();
  }, [open]);
  return (
    <BottomSheetModal
      ref={ref}
      animationConfigs={animationConfigs}
      accessible={false}
      enableDynamicSizing={!snapPoints}
      snapPoints={snapPoints}
      maxDynamicContentSize={layout.maxDynamicContentSize}
      topInset={layout.topInset}
      overrideReduceMotion={reduced ? ReduceMotion.Always : ReduceMotion.System}
      enablePanDownToClose={dismissible}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      onDismiss={() => {
        wasOpen.current = false;
        closing.current = false;
        if (reopenRequested.current && openRef.current) {
          reopenRequested.current = false;
          wasOpen.current = true;
          requestAnimationFrame(() => {
            if (openRef.current) ref.current?.present();
          });
          return;
        }
        reopenRequested.current = false;
        closeRef.current();
      }}
      onChange={(index) => {
        if (index >= 0 && closing.current) {
          ref.current?.dismiss();
          return;
        }
        if (index >= 0 && Platform.OS !== 'web') {
          const node = findNodeHandle(heading.current);
          if (node) AccessibilityInfo.setAccessibilityFocus(node);
        }
      }}
      backgroundStyle={{ backgroundColor: brandColors.bg, borderRadius: 28 }}
      handleIndicatorStyle={{ backgroundColor: '#C8C3BA', width: 34 }}
      backdropComponent={(props) => (
        <BottomSheetBackdrop
          {...props}
          appearsOnIndex={0}
          disappearsOnIndex={-1}
          pressBehavior={dismissible ? 'close' : 'none'}
          opacity={0.35}
        />
      )}
    >
      <SheetContext.Provider value={true}>
        <SheetScrollContext.Provider value={resetScroll}>
          <BottomSheetScrollView
            ref={scroll}
            nativeID={dialogId}
            accessibilityLabel={title}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
            aria-hidden={!open}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{
              paddingLeft: layout.paddingLeft,
              paddingRight: layout.paddingRight,
              paddingTop: 4,
              paddingBottom: layout.paddingBottom,
              gap: 16,
            }}
            accessibilityViewIsModal
            onAccessibilityEscape={dismiss}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                justifyContent: 'space-between',
              }}
            >
              <Text
                key={fontScale}
                ref={heading}
                accessibilityRole="header"
                allowFontScaling
                maxFontSizeMultiplier={0}
                style={textStyle({
                  fontFamily: fonts.display,
                  ...typeScale.title,
                  letterSpacing: -0.4,
                  color: brandColors.ink,
                  flex: 1,
                  fontWeight: '600',
                })}
              >
                {title}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close panel"
                disabled={!dismissible}
                accessibilityState={{ disabled: !dismissible }}
                onPress={dismiss}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: brandColors.line,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="close" size={20} color={brandColors.ink} />
              </Pressable>
            </View>
            {children}
          </BottomSheetScrollView>
        </SheetScrollContext.Provider>
      </SheetContext.Provider>
    </BottomSheetModal>
  );
}
