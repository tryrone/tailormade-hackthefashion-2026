import React, { useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import {
  type OutfitPreview as Preview,
  previewColours,
  type PreviewColour,
} from '@tailormade/core';
import { BodyScene } from './BodyScene';
import { sceneScript } from './body3d/bundle';
import { useMotionPreference } from './useMotionPreference';
import { Notice, Txt, light as c } from './ui';
export function OutfitPreview({
  value,
  referenceGarment,
  large = false,
}: {
  value: Preview;
  large?: boolean;
  referenceGarment?: { base64: string; weights: Record<string, number> };
}) {
  const [failed, setFailed] = useState(false),
    [rotation, setRotation] = useState(0),
    [zoom, setZoom] = useState(1),
    [reset, setReset] = useState(0);
  const reduced = useMotionPreference();
  const { height } = useWindowDimensions();
  const html = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src blob:"><style>html,body{margin:0;height:100%;overflow:hidden;background:#F0EFEB}canvas{display:block}</style></head><body><script>window.guideConfig=${JSON.stringify({ form: value.form, reduced, rotation, zoom, preview: { ...value, hex: previewColours[value.colour] }, referenceGarment, reset }).replace(/</g, '\\u003c')};</script><script>${sceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`,
    [value, referenceGarment, reduced, rotation, zoom, reset],
  );
  return (
    <View style={{ gap: 12 }}>
      <Txt>
        Visual preview only. Fit is never guaranteed. Confirm final details with your tailor.
      </Txt>
      {failed || !referenceGarment ? (
        <Notice>
          A reviewed reference-based 3D preview is unavailable. Your order can continue without it.
        </Notice>
      ) : (
        <View
          style={{
            height: large ? Math.max(300, Math.min(560, height * 0.55)) : 390,
            borderRadius: 16,
            overflow: 'hidden',
          }}
        >
          <BodyScene
            title="Rotatable 3D outfit preview"
            html={html}
            onError={() => setFailed(true)}
          />
        </View>
      )}
      <Txt muted variant="supporting">
        Drag to rotate. Pinch to zoom. Proportions and cut are approximate. Fabric behaviour is
        illustrative; actual material properties have not been measured.
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[
          { title: 'Rotate 90°', press: () => setRotation((r) => r + Math.PI / 2) },
          { title: 'Zoom in', press: () => setZoom((z) => Math.min(1.5, z + 0.15)) },
          { title: 'Zoom out', press: () => setZoom((z) => Math.max(0.8, z - 0.15)) },
          {
            title: 'Reset view',
            press: () => {
              setRotation(0);
              setZoom(1);
              setReset((n) => n + 1);
            },
          },
        ].map((control) => (
          <Pressable
            key={control.title}
            accessibilityRole="button"
            accessibilityLabel={control.title}
            onPress={control.press}
            style={{
              width: '48%',
              minHeight: 48,
              borderRadius: 12,
              backgroundColor: c.soft,
              padding: 10,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Txt variant="supporting" style={{ fontWeight: '600' }}>
              {control.title}
            </Txt>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function PreviewColourPicker({
  value,
  onChange,
}: {
  value: PreviewColour;
  onChange: (value: PreviewColour) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="supporting" style={{ fontWeight: '600' }}>
        Preview colour
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(previewColours) as PreviewColour[]).map((colour) => (
          <Pressable
            key={colour}
            accessibilityRole="radio"
            accessibilityLabel={`Preview colour: ${colour}`}
            accessibilityState={{ checked: colour === value }}
            aria-checked={colour === value}
            onPress={() => onChange(colour)}
            style={{
              minHeight: 48,
              padding: 12,
              gap: 8,
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colour === value ? c.ink : c.soft,
            }}
          >
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: previewColours[colour],
                borderWidth: 1,
                borderColor: '#B7B2A9',
              }}
            />
            <Txt variant="supporting" style={{ color: colour === value ? c.surface : c.ink }}>
              {colour.charAt(0).toUpperCase() + colour.slice(1)}
              {colour === value ? ' ✓' : ''}
            </Txt>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
