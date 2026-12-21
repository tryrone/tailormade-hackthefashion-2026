import { brandColors } from '@tailormade/core';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { LoadingArtwork } from './LoadingArtwork';
import { FabricReveal } from './FabricReveal';
import type { WelcomeArtFrame } from './LaunchPresentation';
import { LaunchMotionView, type LaunchKeyframes, type LaunchPlayback } from './LaunchMotion';
import { motion } from './motion';
import { useMotionSettings } from './useMotionPreference';
import { fonts, typeScale } from './typography';

const backgroundReveal: LaunchKeyframes = {
  '0%': { opacity: 1 },
  '78%': { opacity: 1 },
  '100%': { opacity: 0 },
};
const wordmarkReveal: LaunchKeyframes = {
  '0%': { opacity: 0, transform: [{ translateY: 8 }] },
  '65%': { opacity: 0, transform: [{ translateY: 8 }] },
  '85%': { opacity: 1, transform: [{ translateY: 0 }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }] },
};
const promiseReveal: LaunchKeyframes = {
  '0%': { opacity: 0, transform: [{ translateY: 6 }] },
  '78%': { opacity: 0, transform: [{ translateY: 6 }] },
  '98%': { opacity: 1, transform: [{ translateY: 0 }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }] },
};
const labelReveal: LaunchKeyframes = {
  '0%': { opacity: 0 },
  '85%': { opacity: 0 },
  '100%': { opacity: 1 },
};

/** Process launch owns the fabric entrance; ongoing loading uses the stitch loop. */
export function BrandLoader({
  label = 'Opening TailorMade…',
  fontsReady = true,
  animate = false,
  ready = true,
  welcome = false,
  destination,
  onComplete,
  onStart,
  onReveal,
  onLayout,
}: {
  label?: string;
  fontsReady?: boolean;
  animate?: boolean;
  ready?: boolean;
  welcome?: boolean;
  destination?: WelcomeArtFrame;
  onComplete?: () => void;
  onStart?: () => void;
  onReveal?: () => void;
  onLayout?: () => void;
}) {
  const { reduced, systemReady } = useMotionSettings();
  const { width, height } = useWindowDimensions();
  const duration = welcome ? motion.brandWelcome : motion.brand;
  const [phase, setPhase] = useState<LaunchPlayback['phase']>(animate ? 'idle' : 'finished');
  const finished = useRef(false);
  const callbacks = useRef({ onComplete, onReveal, onStart });
  callbacks.current = { onComplete, onReveal, onStart };
  const settle = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setPhase('finished');
    if (welcome) callbacks.current.onReveal?.();
    callbacks.current.onComplete?.();
  }, [welcome]);

  const finalWidth =
    welcome && destination ? destination.width : Math.min(320, width - 48, height * 0.7);
  const targetX = welcome && destination ? destination.x + destination.width / 2 : width / 2;
  const targetY =
    welcome && destination
      ? destination.y + destination.height / 2
      : height < 600
        ? height * 0.36
        : height / 2 - 42;
  const target = { x: targetX - width / 2, y: targetY - height / 2, scale: finalWidth / 320 };
  const latestTarget = useRef(target);
  latestTarget.current = target;
  const [entranceTarget, setEntranceTarget] = useState({ x: 0, y: 0, scale: 1 });
  const hasDestination = !welcome || !!destination;
  useEffect(() => {
    if (!animate || !systemReady || !fontsReady || !ready || finished.current) return;
    if (reduced) {
      settle();
      return;
    }
    // Register the real destination before creating the keyframes. Changing an animation
    // name mid-flight restarts its clock in the browser and causes a visible jump.
    if (!hasDestination) return;
    setEntranceTarget(latestTarget.current);
    setPhase('playing');
    callbacks.current.onStart?.();
    // Timers signal lifecycle boundaries only. Rendering never depends on JS frame ticks.
    const revealTimer = welcome
      ? setTimeout(() => {
          if (!finished.current) callbacks.current.onReveal?.();
        }, duration * 0.9)
      : undefined;
    const completeTimer = setTimeout(settle, duration + motion.brandHold);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });
    return () => {
      clearTimeout(revealTimer);
      clearTimeout(completeTimer);
      subscription.remove();
    };
  }, [animate, systemReady, fontsReady, ready, reduced, hasDestination, welcome, duration, settle]);

  const viewport = useRef({ width, height });
  useEffect(() => {
    const changed = viewport.current.width !== width || viewport.current.height !== height;
    viewport.current = { width, height };
    // Finish gracefully on rotation/resizing; don't restart a partially played entrance.
    if (changed && phase === 'playing') settle();
  }, [width, height, phase, settle]);
  // A separate transition corrects late layout measurements without restarting the entrance.
  const geometry = entranceTarget;
  const correctionScale = phase === 'idle' ? 1 : target.scale / entranceTarget.scale;
  const correctionX = phase === 'idle' ? 0 : target.x - correctionScale * entranceTarget.x;
  const correctionY = phase === 'idle' ? 0 : target.y - correctionScale * entranceTarget.y;
  const stageFrames = useMemo<LaunchKeyframes>(
    () => ({
      '0%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      '15%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      '65%': {
        transform: [
          { translateX: geometry.x },
          { translateY: geometry.y },
          { scale: geometry.scale },
        ],
      },
      '100%': {
        transform: [
          { translateX: geometry.x },
          { translateY: geometry.y },
          { scale: geometry.scale },
        ],
      },
    }),
    [geometry.x, geometry.y, geometry.scale],
  );
  const playback = useMemo<LaunchPlayback>(() => ({ phase, duration }), [phase, duration]);
  return (
    <View
      style={s.root}
      onLayout={onLayout}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      {welcome ? (
        <LaunchMotionView
          playback={playback}
          frames={backgroundReveal}
          style={[StyleSheet.absoluteFill, { backgroundColor: brandColors.bg }]}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: brandColors.bg }]} />
      )}
      {animate ? (
        <Animated.View
          style={{
            position: 'absolute',
            left: (width - 320) / 2,
            top: (height - 280) / 2,
            width: 320,
            height: 280,
            transform: [
              { translateX: correctionX },
              { translateY: correctionY },
              { scale: correctionScale },
            ],
            transitionProperty: 'transform',
            transitionDuration: reduced ? 0 : motion.selection,
            transitionTimingFunction: 'ease-out',
          }}
        >
          <LaunchMotionView
            playback={playback}
            frames={stageFrames}
            style={{ width: 320, height: 280 }}
          >
            <FabricReveal playback={playback} />
          </LaunchMotionView>
        </Animated.View>
      ) : (
        <LoadingArtwork />
      )}
      {!welcome && (
        <View
          style={[
            s.copy,
            animate
              ? height < 600
                ? { bottom: 18 }
                : { top: targetY + (finalWidth * 280) / 320 / 2 + 8 }
              : { top: height / 2 + 74 },
            { opacity: fontsReady ? 1 : 0 },
          ]}
        >
          <LaunchMotionView playback={playback} frames={wordmarkReveal}>
            <Text
              allowFontScaling={false}
              style={[s.brand, fontsReady && { fontFamily: fonts.brand }]}
            >
              tailor<Text style={{ color: brandColors.ink }}>made</Text>
            </Text>
          </LaunchMotionView>
          <LaunchMotionView playback={playback} frames={promiseReveal}>
            <Text style={[s.promise, fontsReady && { fontFamily: fonts.body }]}>Made for you.</Text>
          </LaunchMotionView>
        </View>
      )}
      {!welcome && height >= 600 && (
        <LaunchMotionView playback={playback} frames={labelReveal} style={s.labelPosition}>
          <Text
            style={[
              s.label,
              { opacity: fontsReady ? 1 : 0 },
              fontsReady && { fontFamily: fonts.body },
            ]}
          >
            {label}
          </Text>
        </LaunchMotionView>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  copy: { position: 'absolute', alignItems: 'center', gap: 10, paddingHorizontal: 24 },
  brand: { ...typeScale.section, letterSpacing: -1, color: brandColors.accent },
  promise: { ...typeScale.supporting, color: brandColors.ink },
  labelPosition: { position: 'absolute', bottom: '8%', paddingHorizontal: 24 },
  label: { ...typeScale.caption, color: brandColors.muted, textAlign: 'center' },
});
