import React, { useEffect } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function OrbitDot({
  index,
  orbit,
  detach,
}: {
  index: number;
  orbit: SharedValue<number>;
  detach: SharedValue<number>;
}) {
  const animatedProps = useAnimatedProps(() => {
    const angle = orbit.value + (index * Math.PI * 2) / 3;
    return {
      cx: 60 + Math.cos(angle) * 13 * detach.value,
      cy: 44 + Math.sin(angle) * 9 * detach.value,
      r: index === 0 ? 6 : 3.8,
      opacity: detach.value,
    };
  });
  return <AnimatedCircle animatedProps={animatedProps} fill="#000000" />;
}

/** Vector geometry is driven on the UI thread; no React renders for scroll frames. */
export function LiquidRefreshIndicator({
  pull,
  busy,
  enabled,
}: {
  pull: SharedValue<number>;
  busy: boolean;
  enabled: boolean;
}) {
  const hold = useSharedValue(0);
  const detach = useSharedValue(0);
  const orbit = useSharedValue(0);
  useEffect(() => {
    if (!enabled) {
      cancelAnimation(hold);
      cancelAnimation(detach);
      cancelAnimation(orbit);
      hold.value = 0;
      detach.value = 0;
      orbit.value = 0;
      return;
    }
    hold.value = withSpring(busy ? 1 : 0, { damping: 18, stiffness: 180 });
    detach.value = withTiming(busy ? 1 : 0, { duration: busy ? 220 : 180 });
    if (busy)
      orbit.value = withRepeat(
        withTiming(Math.PI * 2, { duration: 1050, easing: Easing.linear }),
        -1,
      );
    else {
      cancelAnimation(orbit);
      orbit.value = 0;
    }
    return () => {
      cancelAnimation(hold);
      cancelAnimation(detach);
      cancelAnimation(orbit);
    };
  }, [busy, enabled, hold, detach, orbit]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        cancelAnimation(orbit);
        cancelAnimation(hold);
        cancelAnimation(detach);
      }
    });
    return () => sub.remove();
  }, [orbit, hold, detach]);
  const style = useAnimatedStyle(() => ({
    opacity: enabled ? Math.min(1, Math.max(pull.value, hold.value * 80) / 20) : 0,
  }));
  const shape = useAnimatedProps(() => {
    const length = Math.min(70, Math.max(pull.value * 0.58, hold.value * 54));
    const y = 9 + length;
    const neck = Math.max(2.5, 11 - length * 0.11);
    return {
      d: `M 40 1 Q 60 -2 80 1 C 80 10 ${60 + neck} 4 ${60 + neck} ${y - 13} C ${60 + neck} ${y - 7} 70 ${y - 4} 70 ${y + 2} C 70 ${y + 16} 50 ${y + 16} 50 ${y + 2} C 50 ${y - 4} ${60 - neck} ${y - 7} ${60 - neck} ${y - 13} C ${60 - neck} 4 40 10 40 1 Z`,
      opacity: 1 - detach.value,
    };
  });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
      <Animated.View
        testID="liquid-refresh-art"
        style={[s.art, style]}
        accessible={false}
        aria-hidden
      >
        <Svg width={120} height={104} viewBox="0 0 120 104" accessible={false}>
          <AnimatedPath animatedProps={shape} fill="#000000" />
          {[0, 1, 2].map((index) => (
            <OrbitDot key={index} index={index} orbit={orbit} detach={detach} />
          ))}
        </Svg>
      </Animated.View>
    </View>
  );
}
const s = StyleSheet.create({
  // The page begins below the safe area; overlap its top edge to meet the island.
  art: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? -12 : 0,
    alignSelf: 'center',
    width: 120,
    height: 104,
  },
});
