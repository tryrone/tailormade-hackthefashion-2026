import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { View } from 'react-native';
import {
  approximateModelCaptureConfig,
  type ApproximateModelForm,
  type ApproximateModelShape,
} from '@tailormade/core';
import { BodyScene } from './BodyScene';
import { sceneScript } from './body3d/bundle';
import { Button, Notice } from './ui';
/** Separate stock-model capture. Never falls back from a failed measurement-based capture. */
export function ApproximateModelCapture({
  form,
  shape = 'standard',
  height = 460,
  providerCapture = false,
  onCapture,
}: {
  form: ApproximateModelForm;
  shape?: ApproximateModelShape;
  height?: number;
  providerCapture?: boolean;
  onCapture: (png: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const live = useRef(false);
  useFocusEffect(
    useCallback(() => {
      live.current = true;
      setFocused(true);
      setFailed(false);
      return () => {
        live.current = false;
        setFocused(false);
      };
    }, []),
  );
  const html = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data: blob:;connect-src blob:"><style>html,body{margin:0;height:100%;overflow:hidden;background:#F0EFEB}</style></head><body><script>window.ReactNativeWebView=window.ReactNativeWebView||{postMessage(value){try{const m=JSON.parse(value);if(m.type==='avatar-snapshot')parent.postMessage({avatarSnapshot:m.png},'*');}catch{}}};window.guideConfig=${JSON.stringify({ ...approximateModelCaptureConfig(form, shape), providerCapture }).replace(/</g, '\\u003c')};</script><script>${sceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`,
    [form, shape, providerCapture],
  );
  if (!focused) return null;
  return failed ? (
    <>
      <Notice>The standard model could not be captured. No image was sent.</Notice>
      <Button
        secondary
        title="Retry local model capture"
        onPress={() => {
          setFailed(false);
          setAttempt((value) => value + 1);
        }}
      />
    </>
  ) : (
    <View style={{ height, overflow: 'hidden' }}>
      <BodyScene
        key={attempt}
        html={html}
        onSnapshot={(png) => {
          if (live.current) onCapture(png);
        }}
        onError={() => {
          if (live.current) setFailed(true);
        }}
        title="Standard illustration model, not your measured body"
      />
    </View>
  );
}
