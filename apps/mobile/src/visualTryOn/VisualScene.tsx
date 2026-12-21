import React, { useEffect, useMemo, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import { visualTryOnHtml, type VisualCommand } from './html';
import { engineeringAvatar, avatarKey, type VisualAvatar } from './body';
export function VisualScene({
  edit,
  camera,
  onError,
  avatar = engineeringAvatar,
  onUnsupported,
}: {
  edit: VisualCommand;
  camera: VisualCommand;
  onError: () => void;
  avatar?: VisualAvatar;
  onUnsupported?: () => void;
}) {
  const identity = avatarKey(avatar);
  const html = useMemo(() => visualTryOnHtml(avatar), [identity]);
  const ref = useRef<WebView<object>>(null),
    error = useRef(onError);
  error.current = onError;
  const unsupported = useRef(onUnsupported ?? onError);
  unsupported.current = onUnsupported ?? onError;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
  }, [html]);
  useEffect(() => {
    const timer = setTimeout(() => error.current(), 15000);
    if (ready) clearTimeout(timer);
    return () => clearTimeout(timer);
  }, [ready]);
  useEffect(() => {
    if (ready)
      ref.current?.injectJavaScript(
        `window.visualTryOnCommand?.(${JSON.stringify(edit).replace(/</g, '\\u003c')});true;`,
      );
  }, [ready, edit]);
  useEffect(() => {
    if (ready)
      ref.current?.injectJavaScript(`window.visualTryOnCommand?.(${JSON.stringify(camera)});true;`);
  }, [ready, camera]);
  return (
    <WebView<object>
      ref={ref}
      accessibilityLabel="Local dress photo on rotatable trial avatar"
      source={{ html }}
      originWhitelist={['about:blank']}
      onShouldStartLoadWithRequest={(request) => request.url === 'about:blank'}
      scrollEnabled={false}
      onMessage={(event) => {
        if (event.nativeEvent.data === 'ready') setReady(true);
        if (event.nativeEvent.data === 'error') error.current();
        if (event.nativeEvent.data === 'unsupported-body') unsupported.current();
      }}
      onError={() => error.current()}
      onContentProcessDidTerminate={() => error.current()}
      style={{ flex: 1, backgroundColor: 'transparent' }}
    />
  );
}
