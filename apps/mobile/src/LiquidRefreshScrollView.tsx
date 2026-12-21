import React, { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type ScrollViewProps,
} from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';
import { brandColors as c } from '@tailormade/core';
import { useMotionPreference } from './useMotionPreference';
import { LiquidRefreshIndicator } from './LiquidRefreshIndicator';
import { fonts } from './typography';

type Props = Omit<ScrollViewProps, 'refreshControl'> & { onRefresh: () => void | Promise<void> };
const spring = { damping: 21, stiffness: 220 };

/** Native refresh owns the iOS gesture. The web adapter only captures downward pulls at the top. */
export const LiquidRefreshScrollView = forwardRef<ScrollView, Props>(
  function LiquidRefreshScrollView({ onRefresh, children, ...props }, forwardedRef) {
    const scroll = useRef<ScrollView>(null);
    const pending = useRef(false);
    const alive = useRef(true);
    const finishTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
    const focused = useIsFocused();
    const reduced = useMotionPreference();
    const pull = useSharedValue(0);
    const callback = useRef(onRefresh);
    callback.current = onRefresh;
    const active = focused && appActive;
    const enabled = active && !reduced && Platform.OS !== 'android';
    const activeNow = useRef(active);
    activeNow.current = active;
    useEffect(() => {
      alive.current = true;
      const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
      return () => {
        alive.current = false;
        clearTimeout(finishTimer.current);
        sub.remove();
      };
    }, []);
    useEffect(() => {
      if (!active) pull.value = 0;
    }, [active, pull]);
    const start = useCallback(async () => {
      if (pending.current || !alive.current || !activeNow.current) return;
      pending.current = true;
      setBusy(true);
      setFailed(false);
      const started = Date.now();
      try {
        await callback.current();
      } catch {
        if (alive.current) setFailed(true);
      } finally {
        // A fast cached response still gets a coherent detach/settle, without delaying data.
        const finish = () => {
          pending.current = false;
          if (alive.current) setBusy(false);
        };
        if (alive.current)
          finishTimer.current = setTimeout(finish, Math.max(0, 420 - (Date.now() - started)));
        else pending.current = false;
      }
    }, []);
    const assignRef = useCallback(
      (node: ScrollView | null) => {
        scroll.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      },
      [forwardedRef],
    );
    const onScroll = useAnimatedScrollHandler((event) => {
      if (Platform.OS === 'ios') pull.value = Math.min(150, Math.max(0, -event.contentOffset.y));
    });
    // Browser touch/mouse pull: upward/horizontal gestures and interactive targets retain normal behavior.
    useEffect(() => {
      if (Platform.OS !== 'web' || !active) return;
      const node = scroll.current?.getScrollableNode() as HTMLElement | undefined;
      if (!node) return;
      let origin: { x: number; y: number } | undefined;
      let distance = 0;
      const begin = (x: number, y: number, target: EventTarget | null) => {
        if (
          pending.current ||
          node.scrollTop > 0 ||
          !(target instanceof Element) ||
          target.closest(
            'button,a,input,textarea,select,[role="button"],[role="tab"],[role="slider"]',
          )
        )
          return;
        origin = { x, y };
        distance = 0;
      };
      const move = (x: number, y: number, event: Event) => {
        if (!origin) return;
        const dy = y - origin.y;
        if (node.scrollTop > 0 || dy < -8 || Math.abs(x - origin.x) > Math.max(12, dy)) {
          origin = undefined;
          distance = 0;
          pull.value = withSpring(0, spring);
          return;
        }
        if (dy > 8) {
          event.preventDefault();
          distance = Math.min(150, dy * 0.65);
          pull.value = distance;
        }
      };
      const end = () => {
        if (!origin) return;
        origin = undefined;
        const ready = distance >= 76;
        distance = 0;
        pull.value = withSpring(0, spring);
        if (ready) void start();
      };
      const cancel = () => {
        origin = undefined;
        distance = 0;
        pull.value = withSpring(0, spring);
      };
      const down = (e: PointerEvent) => {
        if (e.pointerType !== 'touch' && e.button === 0) {
          begin(e.clientX, e.clientY, e.target);
          if (origin) e.preventDefault();
        }
      };
      const pointerMove = (e: PointerEvent) => {
        if (e.pointerType !== 'touch') move(e.clientX, e.clientY, e);
      };
      const touchStart = (e: TouchEvent) => {
        if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
        else cancel();
      };
      const touchMove = (e: TouchEvent) => {
        if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY, e);
        else cancel();
      };
      node.addEventListener('pointerdown', down);
      window.addEventListener('pointermove', pointerMove, { passive: false });
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', cancel);
      node.addEventListener('touchstart', touchStart, { passive: true });
      node.addEventListener('touchmove', touchMove, { passive: false });
      node.addEventListener('touchend', end);
      node.addEventListener('touchcancel', cancel);
      return () => {
        node.removeEventListener('pointerdown', down);
        window.removeEventListener('pointermove', pointerMove);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', cancel);
        node.removeEventListener('touchstart', touchStart);
        node.removeEventListener('touchmove', touchMove);
        node.removeEventListener('touchend', end);
        node.removeEventListener('touchcancel', cancel);
        pull.value = 0;
      };
    }, [active, pull, start]);
    const webStyle = useAnimatedStyle(() => ({
      transform: [{ translateY: Platform.OS === 'web' && !reduced ? pull.value * 0.65 : 0 }],
    }));
    return (
      <View style={{ flex: 1 }}>
        <Animated.ScrollView
          {...props}
          ref={assignRef}
          onScroll={onScroll}
          scrollEventThrottle={16}
          alwaysBounceVertical
          accessibilityActions={[{ name: 'refresh', label: 'Refresh content' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'refresh') void start();
          }}
          refreshControl={
            Platform.OS !== 'web' ? (
              <RefreshControl
                refreshing={busy}
                onRefresh={() => void start()}
                tintColor={enabled ? 'transparent' : c.accent}
                colors={[c.accent]}
              />
            ) : undefined
          }
        >
          <Animated.View style={webStyle}>{children}</Animated.View>
        </Animated.ScrollView>
        <LiquidRefreshIndicator pull={pull} busy={busy} enabled={enabled} />
        {busy && (
          <View
            pointerEvents="none"
            accessible
            accessibilityRole="progressbar"
            accessibilityLiveRegion="polite"
            accessibilityLabel="Refreshing content"
            accessibilityState={{ busy: true }}
            style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}
          />
        )}
        {busy && !enabled && Platform.OS === 'web' && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 8,
              alignSelf: 'center',
              padding: 10,
              borderRadius: 24,
              backgroundColor: c.bg,
            }}
          >
            <ActivityIndicator color={c.accent} />
          </View>
        )}
        {failed && (
          <Text
            accessibilityRole="alert"
            style={{ color: c.ink, fontFamily: fonts.body, backgroundColor: c.soft, padding: 12 }}
          >
            Couldn’t refresh. Pull down to try again.
          </Text>
        )}
        {Platform.OS === 'web' && <WebRefreshAction busy={busy} onPress={() => void start()} />}
      </View>
    );
  },
);

/** Keyboard users get an action that appears on focus without adding permanent header clutter. */
function WebRefreshAction({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const [focus, setFocus] = useState(false);
  return React.createElement(
    'button',
    {
      type: 'button',
      'aria-label': 'Refresh content',
      disabled: busy,
      onFocus: () => setFocus(true),
      onBlur: () => setFocus(false),
      onClick: onPress,
      style: focus
        ? {
            position: 'absolute',
            right: 12,
            top: 8,
            padding: 12,
            zIndex: 20,
            background: c.bg,
            color: c.accent,
            border: `1px solid ${c.accent}`,
            borderRadius: 12,
          }
        : {
            position: 'absolute',
            width: 1,
            height: 1,
            padding: 0,
            overflow: 'hidden',
            clipPath: 'inset(50%)',
            border: 0,
          },
    },
    'Refresh',
  );
}
