import React, { useEffect, useRef } from 'react';
import type { MeasurementGuideControls } from './body3d/guideControls';
export function BodyScene({
  html,
  onError,
  title = 'Rotatable 3D measurement body',
  onSnapshot,
  guideControls,
  onReady,
}: {
  html: string;
  onError: () => void;
  title?: string;
  onSnapshot?: (png: string) => void;
  guideControls?: MeasurementGuideControls;
  onReady?: () => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null),
    error = useRef(onError),
    snapshot = useRef(onSnapshot);
  const ready = useRef(onReady);
  ready.current = onReady;
  const serializedControls = guideControls ? JSON.stringify(guideControls) : null;
  const controls = useRef(serializedControls);
  controls.current = serializedControls;
  const sendControls = () => {
    if (controls.current)
      ref.current?.contentWindow?.postMessage(
        { type: 'measurement-guide-controls', value: JSON.parse(controls.current) },
        '*',
      );
  };
  useEffect(sendControls, [serializedControls]);
  error.current = onError;
  snapshot.current = onSnapshot;
  useEffect(() => {
    const timer = setTimeout(() => error.current(), 15000);
    const listener = (event: MessageEvent) => {
      if (event.source !== ref.current?.contentWindow) return;
      const png = event.data?.avatarSnapshot;
      if (typeof png === 'string' && png.length < 5600000 && /^data:image\/png;base64,/.test(png)) {
        clearTimeout(timer);
        snapshot.current?.(png);
      }
      if (event.data?.guideReady) {
        clearTimeout(timer);
        sendControls();
        ready.current?.();
      }
      if (event.data?.guideError) {
        clearTimeout(timer);
        error.current();
      }
    };
    window.addEventListener('message', listener);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', listener);
    };
  }, [html]);
  return (
    <iframe
      ref={ref}
      title={title}
      sandbox="allow-scripts"
      srcDoc={html}
      style={{ width: '100%', height: '100%', border: 0 }}
    />
  );
}
