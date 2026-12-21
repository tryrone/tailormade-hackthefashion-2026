import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { BodyScene } from '../BodyScene';
import { Notice } from '../ui';
import { referenceStyleSceneScript } from './referenceStyleScene.generated';
import type { PreparedPhoto } from '../visualTryOn/photo';
import type { PanelPhoto } from '../visualTryOn/panelPhoto';
import type { FamilyBundle } from '../visualTryOn/referenceFamily';
export function ReferenceSleevePreview({
  bundle,
  photo,
  mapping,
}: {
  bundle: FamilyBundle;
  photo?: PreparedPhoto;
  mapping?: PanelPhoto;
}) {
  const asset = bundle.top;
  const [failed, setFailed] = useState(false);
  const html = useMemo(() => {
    if (!asset || asset.enabled !== false) return '';
    const config = JSON.stringify({
      enabled: false,
      body: bundle.body,
      asset,
      underlay: bundle.bottom ?? undefined,
      selection: bundle.identity,
      photo: photo ? { data: photo.data, metadata: photo.metadata } : undefined,
      mapping,
    }).replace(/</g, '\\u003c');
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data: blob:"><style>html,body{margin:0;height:100%;overflow:hidden}</style></head><body><script>window.referenceStyleConfig=${config};</script><script>${referenceStyleSceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
  }, [bundle, asset, photo, mapping]);
  if (!html || failed)
    return <Notice>Candidate inspection unavailable. No other garment was substituted.</Notice>;
  return (
    <View style={{ height: 460, overflow: 'hidden', borderRadius: 16 }}>
      <BodyScene
        html={html}
        title="Disabled sleeve candidate on frozen engineering body; drag to rotate"
        onError={() => setFailed(true)}
      />
    </View>
  );
}
