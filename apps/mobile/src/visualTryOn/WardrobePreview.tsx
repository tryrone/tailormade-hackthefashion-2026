import React, { useMemo } from 'react';
import { View } from 'react-native';
import type { OutfitPreview } from '@tailormade/core';
import { BodyScene } from '../BodyScene';
import { visualSceneScript } from './scene.generated';
import { Notice } from '../ui';
export function WardrobePreview({
  snapshot,
  base64,
  grid,
}: {
  snapshot: OutfitPreview;
  base64: string;
  grid: boolean;
}) {
  const [failed, setFailed] = React.useState(false);
  const html = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data: blob:;connect-src blob:"><style>html,body{margin:0;height:100%;overflow:hidden;background:#F0EFEB}canvas{display:block}</style></head><body><script>window.guideConfig=${JSON.stringify({ form: snapshot.form, preview: snapshot, referenceGarment: { base64, weights: {} }, reduced: true, wardrobeUVGrid: grid }).replace(/</g, '\\u003c')};</script><script>${visualSceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`,
    [snapshot, base64, grid],
  );
  React.useEffect(() => setFailed(false), [html]);
  return failed ? (
    <Notice>Candidate renderer unavailable. This is not an approved garment.</Notice>
  ) : (
    <View style={{ height: 390, borderRadius: 16, overflow: 'hidden' }}>
      <BodyScene
        title="Owned wardrobe candidate inspection"
        html={html}
        onError={() => setFailed(true)}
      />
    </View>
  );
}
