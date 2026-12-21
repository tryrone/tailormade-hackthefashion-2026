import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  View,
  type ImageProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Icon } from './Icon';
import { FullscreenModal } from './FullscreenModal';
import { Txt, light as c } from './ui';

const MAX_ZOOM = 4;

export function loadedPhotoRatio({
  nativeEvent,
  target,
}: Parameters<NonNullable<ImageProps['onLoad']>>[0]) {
  const size = nativeEvent?.source;
  // React Native Web forwards the underlying image load event.
  const webImage = ((nativeEvent as unknown as Event | undefined)?.target ?? target) as unknown as
    HTMLImageElement | undefined;
  const width = size?.width ?? webImage?.naturalWidth;
  const height = size?.height ?? webImage?.naturalHeight;
  return width && height ? width / height : 0;
}

function panLimit(image: number, viewport: number, zoom: number) {
  'worklet';
  return Math.max(0, (image * zoom - viewport) / 2);
}

function clamp(value: number, limit: number) {
  'worklet';
  return Math.max(-limit, Math.min(limit, value));
}

export function PhotoViewer({
  uri,
  title,
  label,
  onClose,
  onRetry,
  unavailable = false,
}: {
  uri?: string;
  title: string;
  label: string;
  onClose: () => void;
  onRetry?: () => void;
  unavailable?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  return (
    <FullscreenModal onRequestClose={onClose} testID="photo-viewer">
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaView style={styles.screen}>
          <View style={styles.header}>
            <Txt accessibilityRole="header" variant="section" style={{ flex: 1 }}>
              {title}
            </Txt>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Close ${title.toLowerCase()}`}
              onPress={onClose}
              style={styles.control}
            >
              <Icon name="close" color={c.ink} />
            </Pressable>
          </View>
          <ZoomablePhoto
            key={JSON.stringify([uri, attempt])}
            uri={uri}
            label={label}
            unavailable={unavailable}
            onRetry={() => {
              onRetry?.();
              setAttempt((value) => value + 1);
            }}
          />
        </SafeAreaView>
      </GestureHandlerRootView>
    </FullscreenModal>
  );
}

function ZoomablePhoto({
  uri,
  label,
  onRetry,
  unavailable,
}: {
  uri?: string;
  label: string;
  onRetry: () => void;
  unavailable: boolean;
}) {
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState(0);
  const [imageStatus, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const status = unavailable ? 'failed' : imageStatus;
  const [percent, setPercent] = useState(100);
  const zoom = useSharedValue(1);
  const startZoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const width = ratio ? Math.min(viewport.width, viewport.height * ratio) : viewport.width;
  const height = ratio ? width / ratio : viewport.height;
  const ready = status === 'ready';

  useEffect(() => {
    if (status !== 'loading') return;
    const timer = setTimeout(() => setStatus('failed'), 15000);
    return () => clearTimeout(timer);
  }, [status]);

  function setZoom(value: number) {
    const next = Math.max(1, Math.min(MAX_ZOOM, value));
    zoom.value = next;
    x.value = clamp(x.value, panLimit(width, viewport.width, next));
    y.value = clamp(y.value, panLimit(height, viewport.height, next));
    setPercent(Math.round(next * 100));
  }

  const pinch = Gesture.Pinch()
    .enabled(ready)
    .onStart(() => {
      startZoom.value = zoom.value;
    })
    .onUpdate(({ scale }) => {
      const next = Math.max(1, Math.min(MAX_ZOOM, startZoom.value * scale));
      zoom.value = next;
      x.value = clamp(x.value, panLimit(width, viewport.width, next));
      y.value = clamp(y.value, panLimit(height, viewport.height, next));
    })
    .onFinalize(() => {
      runOnJS(setPercent)(Math.round(zoom.value * 100));
    });

  const pan = Gesture.Pan()
    .enabled(ready)
    .maxPointers(1)
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate(({ translationX, translationY }) => {
      x.value = clamp(startX.value + translationX, panLimit(width, viewport.width, zoom.value));
      y.value = clamp(startY.value + translationY, panLimit(height, viewport.height, zoom.value));
    });

  const transform = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: zoom.value }],
  }));

  return (
    <>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
        <View
          collapsable={false}
          style={styles.viewport}
          onLayout={({ nativeEvent: { layout } }) => {
            setViewport({ width: layout.width, height: layout.height });
            zoom.value = 1;
            x.value = 0;
            y.value = 0;
            setPercent(100);
          }}
        >
          {!!uri && width > 0 && height > 0 && status !== 'failed' && (
            <Animated.View style={[{ width, height }, transform]}>
              <Image
                accessibilityLabel={ready ? label : undefined}
                source={{ uri }}
                resizeMode="contain"
                style={{ width, height, opacity: ready ? 1 : 0 }}
                onLoad={(event) => {
                  setRatio(loadedPhotoRatio(event));
                  setStatus('ready');
                }}
                onError={() => setStatus('failed')}
              />
            </Animated.View>
          )}
          {!ready && (
            <View style={styles.feedback}>
              {status === 'loading' ? (
                <>
                  <ActivityIndicator color={c.accent} />
                  <Txt accessibilityLiveRegion="polite" variant="supporting">
                    Loading photo…
                  </Txt>
                </>
              ) : (
                <>
                  <Txt accessibilityLiveRegion="polite" variant="supporting">
                    This photo couldn’t be opened.
                  </Txt>
                  <Pressable accessibilityRole="button" onPress={onRetry} style={styles.control}>
                    <Txt variant="supporting">Retry photo</Txt>
                  </Pressable>
                </>
              )}
            </View>
          )}
        </View>
      </GestureDetector>
      <View style={styles.toolbar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
          disabled={!ready || percent <= 100}
          onPress={() => setZoom(percent / 100 - 0.5)}
          style={styles.control}
        >
          <Txt>−</Txt>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reset zoom"
          accessibilityValue={{ text: `${percent}%` }}
          disabled={!ready}
          onPress={() => setZoom(1)}
          style={styles.control}
        >
          <Txt variant="supporting">{percent}%</Txt>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
          disabled={!ready || percent >= MAX_ZOOM * 100}
          onPress={() => setZoom(percent / 100 + 0.5)}
          style={styles.control}
        >
          <Txt>+</Txt>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  viewport: {
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.soft,
  },
  feedback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 16,
  },
  toolbar: { flexDirection: 'row', gap: 8, justifyContent: 'center', padding: 12 },
  control: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 16,
    backgroundColor: c.surface,
  },
});
