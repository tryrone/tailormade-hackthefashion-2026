import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { motionPreviewEnabled } from './avatarMotion/enabled';
import type { ApproximateModelForm, ApproximateModelShape } from '@tailormade/core';
import { MotionScene } from './avatarMotion/MotionScene';
import { avatarMotionHtml } from './avatarMotion/html';
import { Notice, Txt } from './ui';
/** Isolated local motion preview. No measurement, order, upload, provider or capture callbacks. */
export function AdultAvatarMotionPreview({
  form,
  shape = 'standard',
}: {
  form: ApproximateModelForm;
  shape?: ApproximateModelShape;
}) {
  const { height: windowHeight } = useWindowDimensions();
  const [reduced, setReduced] = useState(true),
    [active, setActive] = useState(AppState.currentState === 'active'),
    [focused, setFocused] = useState(false),
    [failed, setFailed] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduced(value);
      })
      .catch(() => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const state = AppState.addEventListener('change', (value) => setActive(value === 'active'));
    return () => {
      live = false;
      motion.remove();
      state.remove();
    };
  }, []);
  useEffect(() => setFailed(false), [form, shape]);
  const html = useMemo(
    () => avatarMotionHtml(form, shape, reduced, Platform.OS !== 'web'),
    [form, shape, reduced],
  );
  if (!motionPreviewEnabled) return null;
  return (
    <View style={{ gap: 10 }}>
      <Txt variant="caption">
        Adult stock illustration, not your body. Licensed authored dance or in-place walk, local
        visual-only, with no outfit animation or fit prediction.
      </Txt>
      {failed ? (
        <Notice>Motion could not load. Your static outfit preview is unchanged.</Notice>
      ) : active && focused ? (
        <View
          style={{
            height: Math.max(360, Math.min(600, windowHeight - 300)),
            borderRadius: 14,
            overflow: 'hidden',
          }}
        >
          <MotionScene
            html={html}
            form={form}
            reducedMotion={reduced}
            title="Optional adult illustration movement"
            onError={() => setFailed(true)}
          />
        </View>
      ) : (
        <Notice>Motion is stopped while this preview is inactive.</Notice>
      )}
    </View>
  );
}
