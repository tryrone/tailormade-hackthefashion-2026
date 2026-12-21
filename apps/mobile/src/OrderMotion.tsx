import { brandColors } from '@tailormade/core';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Platform, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Line } from 'react-native-svg';
import { router } from 'expo-router';
import { useMotionPreference } from './useMotionPreference';
import { motion } from './motion';
import {
  cardTransform,
  hasOrderOrigin,
  clearOrderOrigin,
  saveOrderOrigin,
  takeOrderOrigin,
  validRect,
} from './orderMotionModel';

/** Measure real card geometry; one bounded measurement never strands navigation. */
export function OrderCardOrigin({
  orderId,
  children,
}: {
  orderId: string;
  children: (open: () => void) => React.ReactNode;
}) {
  const view = useRef<View>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false),
    mounted = useRef(true),
    isCurrent = useRef(true),
    reducedNow = useRef(true),
    generation = useRef(0);
  const focused = useIsFocused(),
    reduced = useMotionPreference();
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  isCurrent.current = focused;
  reducedNow.current = reduced;
  useEffect(() => {
    if (!focused) {
      generation.current++;
      pending.current = false;
      if (timer.current) clearTimeout(timer.current);
    }
  }, [focused]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        generation.current++;
        pending.current = false;
        if (timer.current) clearTimeout(timer.current);
        clearOrderOrigin();
      }
    });
    return () => sub.remove();
  }, []);
  function open() {
    if (pending.current || !focused) return;
    pending.current = true;
    const token = ++generation.current;
    let completed = false;
    const navigate = (measured = false) => {
      if (completed || token !== generation.current || !mounted.current || !isCurrent.current)
        return;
      completed = true;
      if (timer.current) clearTimeout(timer.current);
      measured = measured && !reducedNow.current;
      if (!measured) clearOrderOrigin();
      try {
        router.push({
          pathname: '/order/[id]',
          params: { id: orderId, ...(measured ? { cardOrigin: '1' } : {}) },
        });
        timer.current = setTimeout(() => {
          pending.current = false;
        }, 400);
      } catch (error) {
        pending.current = false;
        clearOrderOrigin();
        throw error;
      }
    };
    if (reduced) return navigate();
    timer.current = setTimeout(() => navigate(), 80);
    view.current?.measureInWindow((x, y, width, height) => {
      if (completed || token !== generation.current || !mounted.current || !isCurrent.current)
        return;
      const rect = { x, y, width, height };
      if (validRect(rect)) {
        saveOrderOrigin({ ...rect, orderId, capturedAt: Date.now() });
        navigate(true);
      } else navigate();
    });
  }
  return (
    <View ref={view} collapsable={false} testID={`order-origin-source-${orderId}`}>
      {children(open)}
    </View>
  );
}

/** Measured card chrome expands to the header; text uses uniform scale, never stretches. */
export function OrderCardDestination({
  orderId,
  children,
}: {
  orderId: string;
  children: React.ReactNode;
}) {
  const view = useRef<View>(null),
    progress = useRef(new Animated.Value(1)).current;
  const [preparing, setPreparing] = useState(() => hasOrderOrigin(orderId));
  const [transform, setTransform] = useState<ReturnType<typeof cardTransform>>(null);
  const reduced = useMotionPreference(),
    focused = useIsFocused();
  const measured = useRef(false),
    ready = useRef(false),
    alive = useRef(true),
    generation = useRef(0),
    canAnimate = useRef(false),
    focusedNow = useRef(false);
  canAnimate.current = focused && !reduced;
  focusedNow.current = focused;
  function restoreNavigation() {
    if (alive.current && focusedNow.current) router.setParams({ cardOrigin: undefined });
  }
  function settle() {
    generation.current++;
    progress.stopAnimation();
    progress.setValue(1);
    if (alive.current) {
      setPreparing(false);
      restoreNavigation();
    }
  }
  useEffect(() => {
    alive.current = true;
    const timeout = setTimeout(() => {
      if (!ready.current) settle();
    }, 100);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });
    return () => {
      alive.current = false;
      clearTimeout(timeout);
      generation.current++;
      progress.stopAnimation();
      sub.remove();
    };
  }, []);
  useEffect(() => {
    if (reduced || !focused) settle();
  }, [reduced, focused]);
  function measure() {
    if (measured.current) return;
    measured.current = true;
    const source = takeOrderOrigin(orderId);
    if (!source || !canAnimate.current) {
      settle();
      return;
    }
    const token = generation.current;
    view.current?.measureInWindow((x, y, width, height) => {
      if (token !== generation.current || !alive.current || !canAnimate.current) return;
      const geometry = cardTransform(source, { x, y, width, height });
      if (!geometry) {
        settle();
        return;
      }
      ready.current = true;
      setTransform(geometry);
      progress.setValue(0);
      setPreparing(false);
      // Invalidate only the preparation timeout; a completed measure owns its animation.
      measured.current = true;
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.card,
        easing: Easing.bezier(0.2, 0.8, 0.2, 1),
        useNativeDriver: Platform.OS !== 'web',
      }).start(({ finished }) => {
        if (finished) restoreNavigation();
      });
    });
  }
  const travel =
    transform && !reduced
      ? [
          {
            translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [transform.x, 0] }),
          },
          {
            translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [transform.y, 0] }),
          },
        ]
      : [];
  return (
    <View
      ref={view}
      collapsable={false}
      onLayout={measure}
      style={{ zIndex: 2 }}
      testID="order-origin-destination"
    >
      {transform && !reduced && (
        <Animated.View
          testID="order-origin-chrome"
          pointerEvents="none"
          accessible={false}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: brandColors.surface,
            borderColor: brandColors.line,
            borderWidth: 1,
            borderRadius: 20,
            opacity: preparing
              ? 0
              : progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 0.6, 0] }),
            transform: [
              ...travel,
              {
                scaleX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [transform.scaleX, 1],
                }),
              },
              {
                scaleY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [transform.scaleY, 1],
                }),
              },
            ],
          }}
        />
      )}
      <Animated.View
        style={{
          opacity: preparing
            ? 0
            : transform && !reduced
              ? progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0.6, 1] })
              : 1,
          transform:
            transform && !reduced
              ? [
                  ...travel,
                  {
                    scale: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [Math.min(transform.scaleX, transform.scaleY), 1],
                    }),
                  },
                ]
              : [],
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}
const AnimatedLine = Animated.createAnimatedComponent(Line);
/** Draws only the connector between recorded events. No invented completion state. */
export function RecordedEventConnector({ active, color }: { active: boolean; color: string }) {
  const [height, setHeight] = useState(1);
  const progress = useRef(new Animated.Value(1)).current;
  const reduced = useMotionPreference(),
    focused = useIsFocused();
  useEffect(() => {
    progress.stopAnimation();
    if (!active || reduced || !focused) progress.setValue(1);
    else {
      progress.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.progress,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        progress.stopAnimation();
        progress.setValue(1);
      }
    });
    return () => {
      progress.stopAnimation();
      sub.remove();
    };
  }, [active, reduced, focused, progress]);
  return (
    <View
      testID="recorded-event-connector"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setHeight(Math.max(1, e.nativeEvent.layout.height))}
      style={{ width: 2, flex: 1 }}
    >
      <Svg width={2} height={height}>
        <Line x1={1} x2={1} y1={0} y2={height} stroke={color} strokeOpacity={0.2} strokeWidth={2} />
        <AnimatedLine
          x1={1}
          x2={1}
          y1={0}
          y2={height}
          stroke={color}
          strokeWidth={2}
          strokeDasharray={`${height} ${height}`}
          strokeDashoffset={progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] })}
        />
      </Svg>
    </View>
  );
}
