import { StylistArt } from './StylistArt';
import { brandColors, madeTogetherPath } from '@tailormade/core';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useMotionPreference } from './useMotionPreference';

/** Expressive stylist with a decorative drawn accent; never live order state. */
export function WelcomeThread({ paused = false }: { paused?: boolean }) {
  const reduced = useMotionPreference() || paused;
  const progress = useRef(new Animated.Value(1)).current;
  const [offset, setOffset] = useState(420);
  useEffect(() => {
    progress.stopAnimation();
    if (reduced) {
      setOffset(0);
      return;
    }
    progress.setValue(0);
    const listener = progress.addListener(({ value }) => setOffset(420 * (1 - value)));
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
      progress.removeListener(listener);
    };
  }, [reduced, progress]);
  return (
    <View
      testID="welcome-stitch"
      style={{ position: 'absolute', inset: 0, justifyContent: 'center', padding: 16 }}
    >
      <StylistArt />
      <Svg
        viewBox="0 0 100 100"
        width={48}
        height={48}
        style={{ position: 'absolute', right: 12, top: 22 }}
      >
        <Path
          d={madeTogetherPath}
          fill="none"
          stroke={brandColors.accent}
          strokeWidth={2}
          strokeDasharray={420}
          strokeDashoffset={offset}
        />
      </Svg>
    </View>
  );
}
