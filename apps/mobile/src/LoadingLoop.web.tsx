import React, { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import stitch from '../assets/animations/loading-stitch.json';

export function LoadingLoop() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    let animation: AnimationItem | undefined;
    void import('lottie-web')
      .then(({ default: lottie }) => {
        if (!mounted || !container.current) return;
        animation = lottie.loadAnimation({
          container: container.current,
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData: stitch,
          rendererSettings: { focusable: false },
        });
      })
      .catch(() => {
        // The centered brand mark remains available if the player doesn't load.
      });
    return () => {
      mounted = false;
      animation?.destroy();
    };
  }, []);

  return (
    <div
      ref={container}
      data-testid="fullscreen-loader-animation"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    />
  );
}
