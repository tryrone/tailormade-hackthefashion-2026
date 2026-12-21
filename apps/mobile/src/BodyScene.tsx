import React, { useEffect, useRef } from 'react';
import { WebView } from 'react-native-webview';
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
  const webview = useRef<WebView<object>>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  const serializedControls = guideControls ? JSON.stringify(guideControls) : null;
  const controls = useRef(serializedControls);
  controls.current = serializedControls;
  const sendControls = () => {
    if (controls.current)
      webview.current?.injectJavaScript(
        `window.measurementGuideCommand?.(${controls.current});true;`,
      );
  };
  useEffect(sendControls, [serializedControls]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    error = useRef(onError);
  error.current = onError;
  useEffect(() => {
    timer.current = setTimeout(() => error.current(), 15000);
    return () => clearTimeout(timer.current);
  }, [html]);
  return (
    <WebView
      ref={webview}
      accessibilityLabel={title}
      originWhitelist={['about:blank']}
      source={{ html }}
      javaScriptEnabled
      scrollEnabled={false}
      onShouldStartLoadWithRequest={(request) => request.url === 'about:blank'}
      onMessage={(event) => {
        clearTimeout(timer.current);
        if (event.nativeEvent.data === 'error') error.current();
        if (event.nativeEvent.data === 'ready') {
          sendControls();
          ready.current?.();
        }
        if (onSnapshot && event.nativeEvent.data.length < 5600000) {
          try {
            const value = JSON.parse(event.nativeEvent.data);
            if (
              value.type === 'avatar-snapshot' &&
              typeof value.png === 'string' &&
              /^data:image\/png;base64,/.test(value.png)
            )
              onSnapshot(value.png);
          } catch {
            /* Existing ready/error messages are plain text. */
          }
        }
      }}
      onError={onError}
      onContentProcessDidTerminate={onError}
      style={{ flex: 1, backgroundColor: 'transparent' }}
    />
  );
}
