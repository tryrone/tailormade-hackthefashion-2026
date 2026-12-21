import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  const ref = useRef<HTMLIFrameElement>(null),
    error = useRef(onError);
  error.current = onError;
  const unsupported = useRef(onUnsupported ?? onError);
  unsupported.current = onUnsupported ?? onError;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    const timer = setTimeout(() => error.current(), 15000);
    const listener = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      if (e.data?.guideReady) {
        clearTimeout(timer);
        setReady(true);
      }
      if (e.data?.guideError) {
        clearTimeout(timer);
        error.current();
      }
      if (e.data?.guideUnsupported) {
        clearTimeout(timer);
        unsupported.current();
      }
    };
    window.addEventListener('message', listener);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', listener);
    };
  }, [html]);
  useEffect(() => {
    if (ready) ref.current?.contentWindow?.postMessage(edit, '*');
  }, [edit, ready]);
  useEffect(() => {
    if (ready) ref.current?.contentWindow?.postMessage(camera, '*');
  }, [camera, ready]);
  return (
    <iframe
      ref={ref}
      title="Local dress photo on rotatable trial avatar"
      sandbox="allow-scripts"
      srcDoc={html}
      style={{ width: '100%', height: '100%', border: 0 }}
    />
  );
}
