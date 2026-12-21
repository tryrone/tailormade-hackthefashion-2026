import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import type { AvatarBodySnapshot } from '@tailormade/core';
import { BodyScene } from './BodyScene';
import { sceneScript } from './body3d/bundle';
import { Notice } from './ui';
/** Captures the current saved-measurement avatar without changing or dressing its geometry. */
export function AutomaticAvatarCapture({
  snapshot,
  height = 460,
  providerCapture = false,
  onCapture,
}: {
  snapshot: AvatarBodySnapshot;
  height?: number;
  providerCapture?: boolean;
  onCapture: (png: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const html = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data: blob:;connect-src blob:"><style>html,body{margin:0;height:100%;overflow:hidden;background:#F0EFEB}</style></head><body><script>window.ReactNativeWebView=window.ReactNativeWebView||{postMessage(value){try{const m=JSON.parse(value);if(m.type==='avatar-snapshot')parent.postMessage({avatarSnapshot:m.png},'*');}catch{}}};window.guideConfig=${JSON.stringify({ form: snapshot.form, preview: snapshot, captureAvatar: true, providerCapture, reduced: true, rotation: 0, zoom: 1 }).replace(/</g, '\\u003c')};</script><script>${sceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`,
    [snapshot, providerCapture],
  );
  return failed ? (
    <Notice>
      Your saved measurements could not be rendered within the current avatar limits, or the capture
      failed. No measurements were silently adjusted and no substitute person was generated.
    </Notice>
  ) : (
    <View style={{ height, overflow: 'hidden' }}>
      <BodyScene
        html={html}
        onSnapshot={onCapture}
        onError={() => setFailed(true)}
        title="Existing avatar used for automatic image preview"
      />
    </View>
  );
}
