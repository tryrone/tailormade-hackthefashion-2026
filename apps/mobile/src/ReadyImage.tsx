import React, { useEffect, useRef } from 'react';
import { Animated, Platform, type ImageProps } from 'react-native';
import { motion } from './motion';
import { useMotionPreference } from './useMotionPreference';

type Props = ImageProps & { ready: boolean; identity: string };
/** Key the loader to the result AND its URL so stale loads cannot reveal a replacement. */
export function ReadyImage(props: Props) {
  return <LoadedImage key={props.identity} {...props} />;
}
function LoadedImage({ ready, identity: _identity, onLoad, onError, style, ...props }: Props) {
  const reduced = useMotionPreference();
  const opacity = useRef(new Animated.Value(1)).current;
  const active = useRef(true);
  const revealed = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      opacity.stopAnimation();
    };
  }, [opacity]);
  useEffect(() => {
    if (reduced || !ready) {
      opacity.stopAnimation();
      opacity.setValue(1);
    }
  }, [reduced, ready, opacity]);
  return (
    <Animated.Image
      {...props}
      style={[style, { opacity: reduced ? 1 : opacity }]}
      onLoad={(event) => {
        if (!active.current) return;
        // No hidden loading UI or readiness announcement is driven by this effect.
        if (ready && !revealed.current) {
          revealed.current = true;
          if (!reduced) {
            opacity.setValue(0.82);
            Animated.timing(opacity, {
              toValue: 1,
              duration: motion.reveal,
              useNativeDriver: Platform.OS !== 'web',
            }).start();
          }
        }
        onLoad?.(event);
      }}
      onError={(event) => {
        if (!active.current) return;
        opacity.stopAnimation();
        opacity.setValue(1);
        onError?.(event);
      }}
    />
  );
}
