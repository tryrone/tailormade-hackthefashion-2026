import React, { useEffect, useRef, useState } from 'react';
import { Switch, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { ApproximateModelForm } from '@tailormade/core';
import { Button, Disclosure, Segmented, Txt } from '../ui';
type MotionState = {
  supported: boolean;
  mode: string;
  angle: number;
  adult: boolean;
  playing: boolean;
  paused: boolean;
  disabled: boolean;
  status: string;
};
const initial: MotionState = {
  supported: false,
  mode: 'walk',
  angle: 0,
  adult: false,
  playing: false,
  paused: false,
  disabled: true,
  status: 'Loading local motion preview…',
};
const views = { Front: 0, '3/4': 0.7, Side: Math.PI / 2, Back: Math.PI };
/** Native controls stay in the native accessibility tree; the WebView only draws. */
export function MotionScene({
  html,
  onError,
  form,
  reducedMotion,
}: {
  html: string;
  onError: () => void;
  title?: string;
  form: ApproximateModelForm;
  reducedMotion: boolean;
}) {
  const web = useRef<WebView<object>>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    error = useRef(onError);
  const [state, setState] = useState<MotionState>({
      ...initial,
      mode: form === 'feminine' ? 'dance' : 'walk',
    }),
    [settings, setSettings] = useState(false);
  error.current = onError;
  const modes = form === 'feminine' ? ['dance'] : ['walk'];
  useEffect(() => {
    setState({ ...initial, mode: form === 'feminine' ? 'dance' : 'walk' });
    timer.current = setTimeout(() => error.current(), 15000);
    return () => clearTimeout(timer.current);
  }, [html, form]);
  const command = (type: string, value?: string | number | boolean) =>
    web.current?.injectJavaScript(
      `window.avatarMotionCommand && window.avatarMotionCommand(${JSON.stringify({ type, value })});true;`,
    );
  const label = (mode: string) => (mode === 'dance' ? 'Dance' : 'Walk (in place)');
  return (
    <View style={{ flex: 1 }}>
      <WebView
        ref={web}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        originWhitelist={['about:blank']}
        source={{ html }}
        javaScriptEnabled
        scrollEnabled={false}
        onShouldStartLoadWithRequest={(request) => request.url === 'about:blank'}
        onMessage={(event) => {
          const raw = event.nativeEvent.data;
          if (raw === 'ready' || raw === 'error') {
            clearTimeout(timer.current);
            if (raw === 'error') error.current();
            return;
          }
          if (raw.length > 2000) return;
          try {
            const data = JSON.parse(raw);
            if (
              data.type !== 'avatar-motion-state' ||
              data.version !== 1 ||
              typeof data.status !== 'string' ||
              data.status.length > 180 ||
              !modes.includes(data.mode) ||
              !Object.values(views).includes(data.angle) ||
              !['supported', 'adult', 'playing', 'paused', 'disabled'].every(
                (key) => typeof data[key] === 'boolean',
              )
            )
              return;
            clearTimeout(timer.current);
            setState(data);
          } catch {
            /* Ignore unrelated messages. */
          }
        }}
        onError={() => error.current()}
        onContentProcessDidTerminate={() => error.current()}
        style={{ flex: 1, backgroundColor: '#eeece6' }}
      />
      <View style={{ padding: 10, gap: 8, backgroundColor: '#f9f8f5' }}>
        <Disclosure
          title={`${label(state.mode)} · ${Object.entries(views).find(([, angle]) => angle === state.angle)?.[0] ?? 'Front'}`}
          expanded={settings}
          onExpandedChange={setSettings}
        >
          <Txt variant="caption">
            Choose a motion and view, then press Play. Playback stops automatically.
          </Txt>
          {modes.map((mode) => (
            <Button
              secondary
              key={mode}
              title={(state.mode === mode ? 'Selected: ' : '') + label(mode)}
              disabled={!state.supported || !modes.length}
              onPress={() => command('mode', mode)}
            />
          ))}
          {form === 'feminine' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Switch
                accessibilityLabel="Enable optional dance for this adult model, 18 plus"
                value={state.adult}
                disabled={!state.supported}
                onValueChange={(value) => command('adult', value)}
              />
              <Txt variant="caption" style={{ flex: 1 }}>
                Enable optional dance for this adult model (18+).
              </Txt>
            </View>
          )}
          <Segmented
            label="Viewing angle"
            options={['Front', '3/4', 'Side', 'Back'] as const}
            value={
              (Object.entries(views).find(([, angle]) => angle === state.angle)?.[0] ??
                'Front') as keyof typeof views
            }
            onChange={(view) => command('view', views[view])}
          />
        </Disclosure>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button
              title={state.playing ? 'Pause' : state.paused ? 'Resume' : 'Play'}
              disabled={!state.supported || state.disabled || reducedMotion}
              onPress={() => command('play')}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              secondary
              title="Stop / reset"
              disabled={!state.supported || !modes.length}
              onPress={() => command('stop')}
            />
          </View>
        </View>
        <View accessibilityLiveRegion="polite">
          <Txt variant="caption">{state.status}</Txt>
        </View>
      </View>
    </View>
  );
}
