import { useActiveTask } from './TaskNavigation';
import { brandColors } from '@tailormade/core';
import { GuidedTourTarget } from './GuidedTour';
import type { TourTargetId } from './guidedTourState';
import { useOnboarding } from './Onboarding';
import { useApp } from './state';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { TabBarSurface, currentTabBarMaterial } from './TabBarSurface';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { NavigationIcon } from './NavigationIcon';
import { Txt } from './ui';
import { useMotionPreference } from './useMotionPreference';
import { motion } from './motion';

const BlurContext = createContext<React.RefObject<View | null> | undefined>(undefined);
export function TabBlurTarget({ children }: { children: React.ReactNode }) {
  const target = useRef<View>(null);
  if (Platform.OS !== 'ios') return <View style={{ flex: 1 }}>{children}</View>;
  return (
    <BlurContext.Provider value={target}>
      <BlurTargetView ref={target} style={{ flex: 1 }}>
        {children}
      </BlurTargetView>
    </BlurContext.Provider>
  );
}
function TabIcon({ name, active, reduced }: { name: string; active: boolean; reduced: boolean }) {
  const value = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    value.value = reduced
      ? Number(active)
      : withTiming(Number(active), { duration: motion.selection });
  }, [active, reduced]);
  const style = useAnimatedStyle(
    () => ({
      transform: [{ translateY: -1 * value.value }],
    }),
    [value],
  );
  return (
    <Animated.View style={style}>
      <NavigationIcon route={name} color={active ? brandColors.accent : brandColors.muted} />
    </Animated.View>
  );
}
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const task = useActiveTask();
  const { fontScale } = useWindowDimensions();
  const onboarding = useOnboarding();
  const { data, session } = useApp();
  const insets = useSafeAreaInsets(),
    reduced = useMotionPreference(),
    target = useContext(BlurContext);
  const [width, setWidth] = useState(0),
    [keyboard, setKeyboard] = useState(false),
    [opaque, setOpaque] = useState(true);
  const material = currentTabBarMaterial(opaque);
  const barHeight = fontScale > 1.3 ? 38 + 32 * fontScale : 66;
  const x = useSharedValue(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true)),
      hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    let active = true;
    const transparency =
      Platform.OS === 'web' ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;
    const updateTransparency = () => setOpaque(transparency?.matches ?? true);
    if (transparency) {
      updateTransparency();
      transparency.addEventListener('change', updateTransparency);
    } else
      void AccessibilityInfo.isReduceTransparencyEnabled()
        .then((v) => {
          if (active) setOpaque(v);
        })
        .catch(() => {
          /* Keep the accessible solid fallback if the preference is unavailable. */
        });
    const sub =
      Platform.OS === 'web'
        ? null
        : AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOpaque);
    return () => {
      active = false;
      show.remove();
      hide.remove();
      sub?.remove();
      transparency?.removeEventListener('change', updateTransparency);
    };
  }, []);
  const routes = state.routes.filter(
    (route) =>
      StyleSheet.flatten(descriptors[route.key].options.tabBarItemStyle)?.display !== 'none',
  );
  const selected = routes.findIndex((route) => route.key === state.routes[state.index]?.key);
  const slot = Math.max(0, width - 10) / Math.max(1, routes.length);
  useEffect(() => {
    x.value = reduced
      ? Math.max(0, selected) * slot
      : withTiming(Math.max(0, selected) * slot, { duration: motion.tab });
  }, [selected, slot, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }), [x]);
  if (
    task ||
    keyboard ||
    !onboarding.ready ||
    (!data && !session && !onboarding.seen.customer) ||
    (data?.role === 'tailor' && !onboarding.seen.tailor)
  )
    return null;
  return (
    <View
      pointerEvents="box-none"
      style={[s.position, { bottom: Math.max(insets.bottom, 12) + 4 }]}
    >
      <View
        testID={`tab-bar-${material}`}
        accessibilityRole="tablist"
        accessibilityLabel="Main navigation"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[
          s.bar,
          {
            height: barHeight,
            borderRadius: barHeight / 2,
            borderColor: material === 'solid' ? brandColors.line : 'rgba(255,255,255,0.65)',
          },
        ]}
      >
        <TabBarSurface material={material} target={target} />
        {width > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              s.indicator,
              {
                width: slot,
                backgroundColor: material === 'solid' ? brandColors.soft : 'rgba(112,65,217,0.12)',
              },
              style,
            ]}
          />
        )}
        {routes.map((route, index) => {
          const active = selected === index,
            options = descriptors[route.key].options;
          const tab = (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={options.tabBarAccessibilityLabel || options.title || route.name}
              accessibilityState={{ selected: active }}
              aria-selected={active}
              onPress={() => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!active && !event.defaultPrevented)
                  navigation.navigate(route.name, route.params);
              }}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              style={s.tab}
            >
              <TabIcon name={route.name} active={active} reduced={reduced} />
              <Txt
                variant="caption"
                style={{
                  color: active ? brandColors.ink : brandColors.muted,
                  fontWeight: active ? '700' : '400',
                  fontSize: 12,
                  lineHeight: 16,
                  textAlign: 'center',
                  maxWidth: '100%',
                }}
              >
                {options.title}
              </Txt>
            </Pressable>
          );
          return route.name === 'account' ? (
            tab
          ) : (
            <GuidedTourTarget key={route.key} id={route.name as TourTargetId}>
              {tab}
            </GuidedTourTarget>
          );
        })}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  position: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  bar: {
    width: '100%',
    maxWidth: 516,
    height: 66,
    borderRadius: 34,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: brandColors.line,
    padding: 5,
    flexDirection: 'row',
    boxShadow: '0px 6px 22px rgba(40,29,54,0.12)',
  },
  indicator: {
    position: 'absolute',
    left: 5,
    top: 5,
    bottom: 5,
    borderRadius: 28,
    backgroundColor: brandColors.soft,
  },
  tab: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', gap: 3 },
});
