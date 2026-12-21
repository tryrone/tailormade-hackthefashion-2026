import React from 'react';
import { Platform, type ViewProps } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';

export type LaunchPlayback = {
  phase: 'idle' | 'playing' | 'finished';
  duration: number;
};
export type LaunchKeyframes = CSSAnimationKeyframes;
export const settledLaunch: LaunchPlayback = { phase: 'finished', duration: 0 };

/** Reanimated's native UI-thread keyframes; browser CSS animations on web.
 * Only transform/opacity tracks belong here: no JS frame listeners or SVG path morphs.
 */
export function LaunchMotionView({
  playback = settledLaunch,
  frames,
  rasterize = false,
  style,
  ...props
}: ViewProps & {
  playback?: LaunchPlayback;
  frames: LaunchKeyframes;
  rasterize?: boolean;
}) {
  const endpoint = frames[playback.phase === 'finished' ? '100%' : '0%'];
  return (
    <Animated.View
      {...props}
      shouldRasterizeIOS={Platform.OS === 'ios' && rasterize}
      renderToHardwareTextureAndroid={Platform.OS === 'android' && rasterize}
      style={[
        style,
        endpoint,
        playback.phase === 'playing'
          ? {
              animationName: frames,
              animationDuration: playback.duration,
              animationTimingFunction: 'ease-in-out',
              animationFillMode: 'both',
              animationIterationCount: 1,
            }
          : { animationName: 'none' },
      ]}
    />
  );
}
