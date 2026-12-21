import { Icon } from './Icon';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { BodyScene } from './BodyScene';
import { sceneScript } from './body3d/bundle';
import { useMotionPreference } from './useMotionPreference';
import { AppState, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Stop, Path, Line } from 'react-native-svg';
import { usePalette, Txt, Segmented } from './ui';
import { measurements, type MeasurementKey } from '@tailormade/core';
const points: Partial<Record<MeasurementKey, [number, number]>> = {
  height: [210, 175],
  neck: [140, 65],
  chest: [140, 111],
  waist: [140, 153],
  abdomen: [140, 168],
  hip: [140, 195],
  shoulder: [164, 81],
  back: [140, 125],
  sleeve: [191, 158],
  upperArm: [184, 106],
  wrist: [211, 188],
  thigh: [119, 235],
  knee: [117, 265],
  calf: [118, 282],
  ankle: [119, 308],
  inseam: [134, 252],
  outseam: [102, 252],
  crotch: [140, 219],
  foot: [119, 316],
};
export function StaticBodyGuide({
  selected,
  form,
  back,
  onSelect,
  onView,
  compact = false,
}: {
  compact?: boolean;
  selected: MeasurementKey;
  form: 'masculine' | 'feminine';
  back: boolean;
  onSelect?: (key: MeasurementKey) => void;
  onView?: (back: boolean) => void;
}) {
  const c = usePalette(),
    [x, y] = points[selected] ?? [140, 153];
  return (
    <View
      style={{
        height: compact ? 165 : 280,
        backgroundColor: c.soft,
        borderRadius: 17,
        overflow: 'hidden',
      }}
    >
      <Svg
        width="100%"
        height={compact ? 160 : 270}
        viewBox="0 0 280 340"
        accessibilityLabel={`${form} body illustration, ${back ? 'back' : 'front'} view. Selected: ${measurements[selected][0]}`}
      >
        <Defs>
          <LinearGradient id="bodySkin" x1="0" x2="1">
            <Stop offset="0" stopColor="#C6BFB3" />
            <Stop offset=".5" stopColor="#E7E1D6" />
            <Stop offset="1" stopColor="#B7AFA1" />
          </LinearGradient>
        </Defs>
        <Ellipse cx="140" cy="320" rx="58" ry="6" fill="#DDD8CE" />
        <Path
          d={
            form === 'masculine'
              ? 'M126 49v17l-32 13-15 21-21 86 11 5 27-73 9 49-9 60 16 88h16l12-88 12 88h16l16-88-9-60 9-49 27 73 11-5-21-86-15-21-32-13V49Z'
              : 'M126 49v17l-29 13-14 21-25 86 11 5 30-73 9 26-8 24q-9 23-2 45l14 102h16l12-88 12 88h16l14-102q7-22-2-45l-8-24 9-26 30 73 11-5-25-86-14-21-29-13V49Z'
          }
          fill="url(#bodySkin)"
          stroke="#B6AD9E"
          strokeWidth="1"
        />
        <Ellipse
          cx="140"
          cy="32"
          rx="20"
          ry="25"
          fill="url(#bodySkin)"
          stroke="#B6AD9E"
          strokeWidth="1"
        />
        <Path
          d={
            back
              ? 'M140 80v105M108 88q18 22 32 20 14 2 32-20'
              : 'M126 67q14 15 28 0M140 82v84M109 113q15 8 31 0 15 8 31 0M140 199v28'
          }
          fill="none"
          stroke="#B6AD9E"
          opacity={0.5}
        />
        {['chest', 'waist', 'abdomen', 'hip'].includes(selected) ? (
          <Ellipse
            cx={x}
            cy={y}
            rx="37"
            ry="9"
            fill="#7041D915"
            stroke={c.accent}
            strokeWidth="2"
            strokeDasharray="3 2"
          />
        ) : (
          <Line
            x1={selected === 'height' ? x : x - 12}
            x2={selected === 'height' ? x : x + 12}
            y1={selected === 'height' ? 8 : y}
            y2={selected === 'height' ? 315 : y}
            stroke={c.accent}
            strokeWidth="2"
            strokeDasharray="3 2"
          />
        )}
        <Circle
          cx={x + (['chest', 'waist', 'abdomen', 'hip'].includes(selected) ? 36 : 0)}
          cy={y}
          r="4"
          fill={c.accent}
        />
      </Svg>
      {!compact &&
        onSelect &&
        (
          [
            { key: 'chest', title: 'Chest', top: 65, right: 12 },
            { key: 'waist', title: 'Waist', top: 124, left: 12 },
            { key: 'sleeve', title: 'Sleeve', top: 175, right: 12 },
          ] as const
        ).map((p) => (
          <Pressable
            key={p.key}
            accessibilityRole="button"
            accessibilityLabel={`Measure ${p.title}`}
            onPress={() => onSelect(p.key)}
            style={{
              position: 'absolute',
              top: p.top,
              left: 'left' in p ? p.left : undefined,
              right: 'right' in p ? p.right : undefined,
              minHeight: 44,
              justifyContent: 'center',
              paddingHorizontal: 10,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: selected === p.key ? c.accent : c.line,
              backgroundColor: c.surface,
            }}
          >
            <Txt variant="caption" style={{ color: selected === p.key ? c.accent : c.text }}>
              {p.title}
            </Txt>
          </Pressable>
        ))}
      {onView && (
        <View
          style={{
            position: 'absolute',
            bottom: 9,
            alignSelf: compact ? 'flex-end' : 'center',
            right: compact ? 10 : undefined,
          }}
        >
          <Segmented
            label="View"
            value={back ? 'back' : 'front'}
            options={['front', 'back']}
            onChange={(v) => onView(v === 'back')}
          />
        </View>
      )}
    </View>
  );
}

export function BodyGuide({
  active = true,
  ...props
}: React.ComponentProps<typeof StaticBodyGuide> & { active?: boolean }) {
  const c = usePalette();
  const reduced = useMotionPreference();
  const [fallback, setFallback] = useState(false);
  const [ready, setReady] = useState(false);
  const [turns, setTurns] = useState(0);
  const [viewRevision, setViewRevision] = useState(0);
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    setForeground(AppState.currentState === 'active');
    return () => listener.remove();
  }, []);
  // Keep only the visible guide alive, including when the detailed sheet is open.
  const visible = active && focused && foreground;
  const html = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';"><style>html,body{margin:0;overflow:hidden;height:100%;background:#EEE7FB}canvas{display:block}</style></head><body><script>window.guideConfig=${JSON.stringify({ selected: props.selected, form: props.form, reduced, autoRotate: true, guideAccent: '#7041D9' })};</script><script>${sceneScript.replace(/<\/script/gi, '<\\/script')}</script></body></html>`,
    [props.selected, props.form, reduced],
  );
  useEffect(() => setReady(false), [html, visible, fallback]);
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <View
          style={{
            backgroundColor: c.surface,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: 20,
          }}
        >
          <Txt
            variant="caption"
            style={{ fontSize: 9, lineHeight: 13, fontWeight: '700', letterSpacing: 0.5 }}
          >
            {fallback ? 'Static measurement guide' : '3D MEASUREMENT GUIDE'}
          </Txt>
        </View>
        <Txt
          variant="caption"
          muted
          style={{ fontSize: 10, lineHeight: 15, textTransform: 'capitalize' }}
        >
          {props.form}
        </Txt>
      </View>
      {!visible ? (
        <View style={{ height: props.compact ? 240 : 300, justifyContent: 'center' }}>
          <Txt variant="caption" muted>
            3D guide paused while this view is inactive.
          </Txt>
        </View>
      ) : fallback ? (
        <StaticBodyGuide {...props} onView={undefined} />
      ) : (
        <View style={{ height: props.compact ? 240 : 300, borderRadius: 18, overflow: 'hidden' }}>
          <BodyScene
            html={html}
            guideControls={{ paused, back: props.back, turns, viewRevision }}
            onError={() => setFallback(true)}
            onReady={() => setReady(true)}
          />
        </View>
      )}
      {visible && !fallback && !ready && (
        <Txt variant="caption" muted>
          Loading 3D measurement guide…
        </Txt>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {props.onView && (
          <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
            {(['front', 'back'] as const).map((v) => (
              <Pressable
                key={v}
                accessibilityRole="radio"
                accessibilityLabel={`View: ${v}`}
                accessibilityState={{ checked: props.back === (v === 'back') }}
                aria-checked={props.back === (v === 'back')}
                onPress={() => {
                  props.onView?.(v === 'back');
                  setViewRevision((n) => n + 1);
                  setPaused(true);
                }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 24,
                  backgroundColor: props.back === (v === 'back') ? c.ink : c.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Txt
                  variant="caption"
                  style={{
                    fontWeight: '700',
                    color: props.back === (v === 'back') ? c.surface : c.ink,
                    textTransform: 'capitalize',
                  }}
                >
                  {v}
                </Txt>
              </Pressable>
            ))}
          </View>
        )}
        {!fallback && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Rotate body 90 degrees"
            accessibilityState={{ disabled: !ready }}
            disabled={!ready}
            onPress={() => {
              setPaused(true);
              setTurns((n) => n + 1);
            }}
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              backgroundColor: c.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="refresh" size={20} color={c.ink} />
          </Pressable>
        )}
        {!fallback && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={paused ? 'Resume automatic rotation' : 'Pause automatic rotation'}
            accessibilityState={{ disabled: reduced }}
            disabled={reduced}
            onPress={() => setPaused((v) => !v)}
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              backgroundColor: c.surface,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: reduced ? 0.5 : 1,
            }}
          >
            <Txt>{paused || reduced ? '▷' : 'Ⅱ'}</Txt>
          </Pressable>
        )}
      </View>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Txt variant="caption" muted style={{ fontSize: 10, lineHeight: 15, flex: 1 }}>
          Drag to rotate · guide only, not your body or a fit prediction.
        </Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fallback ? 'Try 3D guide' : 'Use static guide'}
          onPress={() => setFallback((v) => !v)}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Txt
            variant="caption"
            style={{ color: c.accent, fontSize: 11, textDecorationLine: 'underline' }}
          >
            {fallback ? 'Try 3D guide' : 'Static guide'}
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}
