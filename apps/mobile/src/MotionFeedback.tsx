import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, type PressableProps } from 'react-native';
import { motion } from './motion';
import { useMotionPreference } from './useMotionPreference';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/** Presentation only: presses and business handlers never wait for animation. */
export function MotionPressable({
  style,
  onPressIn,
  onPressOut,
  disabled,
  ...props
}: PressableProps) {
  const reduced = useMotionPreference();
  const [pressed, setPressed] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    scale.stopAnimation();
    if (disabled) setPressed(false);
    if (reduced || disabled) scale.setValue(1);
    else
      Animated.timing(scale, {
        toValue: pressed ? motion.pressScale : 1,
        duration: motion.feedback,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    return () => scale.stopAnimation();
  }, [pressed, disabled, reduced, scale]);
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[
        typeof style === 'function' ? style({ pressed }) : style,
        { transform: [{ scale: reduced || disabled ? 1 : scale }] },
      ]}
    />
  );
}

/** Mount only after the real state change, never to predict or submit it. */
export function ConfirmedReveal({
  children,
  reduced,
}: {
  children: React.ReactNode;
  reduced: boolean;
}) {
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    progress.stopAnimation();
    if (reduced) progress.setValue(1);
    else
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.reveal,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    return () => progress.stopAnimation();
  }, [progress, reduced]);
  return (
    <Animated.View
      style={{
        opacity: reduced ? 1 : progress,
        transform: [
          {
            translateY: reduced
              ? 0
              : progress.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** Only newly received, persisted messages travel in; opening history never replays it. */
export function MessageArrival({
  children,
  own,
  animate,
  style,
  testID,
}: {
  children: React.ReactNode;
  own: boolean;
  animate: boolean;
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
  testID?: string;
}) {
  const reduced = useMotionPreference();
  const progress = useRef(new Animated.Value(1)).current;
  const consumed = useRef(false);
  useEffect(() => {
    progress.stopAnimation();
    const shouldAnimate = animate && !consumed.current;
    consumed.current = true;
    if (reduced || !shouldAnimate) progress.setValue(1);
    else {
      progress.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.message,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
    return () => progress.stopAnimation();
  }, [animate, reduced, progress]);
  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        {
          opacity: reduced ? 1 : progress,
          transform: [
            {
              translateX: reduced
                ? 0
                : progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [own ? 12 : -12, 0],
                  }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Retained-form stage transition. Never remounts children or delays their handlers. */
export function StageMotion({
  stage,
  children,
  gap = 12,
}: {
  stage?: string | number;
  children: React.ReactNode;
  gap?: number;
}) {
  const reduced = useMotionPreference();
  const previous = useRef(stage);
  const offset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    offset.stopAnimation();
    if (reduced || stage === undefined || stage === previous.current) offset.setValue(0);
    else {
      const back =
        typeof stage === 'number' &&
        typeof previous.current === 'number' &&
        stage < previous.current;
      offset.setValue(back ? -6 : 6);
      Animated.timing(offset, {
        toValue: 0,
        duration: motion.navigation,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
    previous.current = stage;
    return () => offset.stopAnimation();
  }, [stage, reduced, offset]);
  return (
    <Animated.View style={{ gap, transform: [{ translateY: reduced ? 0 : offset }] }}>
      {children}
    </Animated.View>
  );
}
