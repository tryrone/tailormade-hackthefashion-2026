import React, { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { previewLibraryApi } from '@tailormade/core';
import { client } from '../src/client';
import { useApp } from '../src/state';
import { Gate } from '../src/Gate';
import { OutfitHeader } from '../src/OutfitUI';
import { ReadyImage } from '../src/ReadyImage';
import { loadedPhotoRatio, PhotoViewer } from '../src/PhotoViewer';
import { Button, Notice, Page, Txt, light as c } from '../src/ui';
const library = previewLibraryApi(client);
/** Read-only original output. Opening this route never submits or captures a new model. */
export default function SavedPreview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, demo } = useApp();
  const identity = JSON.stringify([data?.profile.id, demo, id]);
  const current = useRef(identity);
  current.current = identity;
  const version = useRef(0);
  const [result, setResult] = useState<{ identity: string; url: string; until: number }>();
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState<string>();
  const [loaded, setLoaded] = useState<{ url: string; ratio: number }>();
  const refresh = useCallback(async () => {
    const captured = identity,
      sequence = ++version.current;
    setResult(undefined);
    setError('');
    try {
      if (demo) throw new Error('Read-only preview');
      const next = await library.image(id);
      if (current.current === captured && sequence === version.current)
        setResult({
          identity: captured,
          url: next.url!,
          until: Math.min(Date.parse(next.expires_at), Date.now() + 50000),
        });
    } catch {
      if (current.current === captured && sequence === version.current)
        setError(
          'This preview could not be opened. It may have expired. Retry or return to your library.',
        );
    }
  }, [identity, id, demo]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') void refresh();
      }, 50000);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refresh();
        else {
          version.current++;
          setResult(undefined);
        }
      });
      return () => {
        version.current++;
        setViewing(undefined);
        clearInterval(timer);
        sub.remove();
      };
    }, [refresh]),
  );
  const visible = result?.identity === identity && result.until > Date.now() ? result : undefined;
  return (
    <Gate>
      <Page>
        <OutfitHeader title="Your saved preview" fallback="/style-previews" />
        <Txt variant="supporting" muted>
          Style illustration · fit may vary
        </Txt>
        {!visible && !error && <Notice>Opening your saved preview…</Notice>}
        {visible && (
          <ReadyImage
            ready
            identity={identity + visible.url}
            source={{ uri: visible.url }}
            accessibilityLabel="Your original generated outfit preview"
            style={{
              width: '100%',
              aspectRatio: loaded?.url === visible.url ? loaded.ratio : 1,
              resizeMode: 'contain',
              backgroundColor: c.soft,
              borderRadius: 16,
            }}
            onLoad={(event) =>
              setLoaded({
                url: visible.url,
                ratio: Math.max(0.65, Math.min(2, loadedPhotoRatio(event) || 1)),
              })
            }
            onError={() => {
              setResult(undefined);
              setError('The private image link could not load. Refresh to try again.');
            }}
          />
        )}
        {visible && loaded?.url === visible.url && (
          <Button
            secondary
            icon="expandPhoto"
            title="View full preview"
            onPress={() => setViewing(identity)}
          />
        )}
        {viewing === identity && (
          <PhotoViewer
            uri={visible?.url}
            title="Outfit preview"
            label="Full saved outfit preview"
            unavailable={Boolean(error)}
            onClose={() => setViewing(undefined)}
            onRetry={() => void refresh()}
          />
        )}
        {!!error && <Notice error>{error}</Notice>}
        <Button secondary title="Refresh private image" onPress={refresh} />
      </Page>
    </Gate>
  );
}
