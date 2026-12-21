import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import {
  previewLibraryApi,
  type PreviewLibraryItem,
  type PreviewLibraryPage,
} from '@tailormade/core';
import { useApp } from '../src/state';
import { client } from '../src/client';
import { Gate } from '../src/Gate';
import { ScreenHeading, EmptyArtwork, TaskSection } from '../src/DesignSystem';
import { OutfitHeader } from '../src/OutfitUI';
import { Button, Notice, Page, PreviewNote, Txt, light as c } from '../src/ui';
import { Icon } from '../src/Icon';
import { MotionPressable } from '../src/MotionFeedback';
import { StyleLookArt } from '../src/StyleLookArt';
import { TextLink } from '../src/ProfileUI';
const library = previewLibraryApi(client);
const empty = (): PreviewLibraryPage => ({ items: [], next_cursor: null });
export default function StylePreviews() {
  const { data, demo } = useApp();
  const identity = JSON.stringify([data?.profile.id, demo]);
  const current = useRef(identity);
  current.current = identity;
  const version = useRef(0);
  const [result, setResult] = useState<{ identity: string; page: PreviewLibraryPage }>();
  const [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const page = result?.identity === identity ? result.page : empty();
  const load = useCallback(
    async (append = false, cursor: PreviewLibraryPage['next_cursor'] = null) => {
      const captured = identity,
        sequence = ++version.current;
      setLoading(true);
      setError('');
      try {
        const next = demo ? empty() : await library.page(cursor);
        if (current.current !== captured || sequence !== version.current) return;
        setResult((previous) => ({
          identity: captured,
          page: {
            ...next,
            items:
              append && previous?.identity === captured
                ? Array.from(
                    new Map(
                      [...previous.page.items, ...next.items].map((item) => [item.key, item]),
                    ).values(),
                  )
                : next.items,
          },
        }));
      } catch {
        if (current.current === captured && sequence === version.current)
          setError('Your preview library could not be loaded. Please retry.');
      } finally {
        if (current.current === captured && sequence === version.current) setLoading(false);
      }
    },
    [identity, demo],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        version.current++;
      };
    }, [load]),
  );
  const items = page.items.filter(
    (item) => !item.expires_at || Date.parse(item.expires_at) > Date.now(),
  );
  return (
    <Gate>
      <Page refreshing={loading} onRefresh={() => load()}>
        <OutfitHeader title="" fallback="/account" />
        <ScreenHeading
          title="Ideas worth keeping"
          subtitle="Open a saved outfit picture or revisit a reviewed 3D preview."
          eyebrow="PREVIEW LIBRARY"
        />
        {!!error && (
          <>
            <Notice error>{error}</Notice>
            <Button secondary title="Retry preview library" onPress={() => load()} />
          </>
        )}
        {items.length > 0 && (
          <View style={{ gap: 10 }}>
            <Txt variant="section" accessibilityRole="header">
              Saved previews
            </Txt>
            {items.map((item) => (
              <LibraryEntry item={item} key={item.key} />
            ))}
          </View>
        )}
        {!loading && !error && items.length === 0 && (
          <EmptyArtwork
            pose="fit"
            title="Your previews will appear here"
            detail="Outfit pictures stay available until their expiry date."
          />
        )}
        {loading && <Notice>Loading your preview records…</Notice>}
        {page.next_cursor && (
          <Button
            secondary
            disabled={loading}
            title="Load more previews"
            onPress={() => load(true, page.next_cursor)}
          />
        )}
        <TaskSection tone="mint" title="Try another look">
          <Button
            tone="ink"
            icon="image"
            title="Explore a preview"
            onPress={() => router.push('/visual-outfit-preview')}
          />
          <TextLink title="Choose a model" onPress={() => router.push('/models')} />
        </TaskSection>
        {demo && <PreviewNote role="customer" />}
      </Page>
    </Gate>
  );
}

const previewDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
function LibraryEntry({ item }: { item: PreviewLibraryItem }) {
  const type =
    item.kind === 'reviewed_3d'
      ? 'Reviewed 3D preview'
      : item.kind === 'request_2d'
        ? 'Request outfit picture'
        : 'Outfit picture';
  const requestNumber = item.order_id ? `#${item.order_id.slice(-6).toUpperCase()}` : null;
  const expiry = item.expires_at
    ? `Available until ${previewDate.format(new Date(item.expires_at))}`
    : null;
  const description = [type, requestNumber && `Request ${requestNumber}`]
    .filter(Boolean)
    .join(' · ');
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={`View preview for ${item.title}${requestNumber ? `, request ${requestNumber}` : ''}`}
      accessibilityHint={[type, expiry].filter(Boolean).join('. ')}
      onPress={() =>
        item.kind === 'reviewed_3d' && item.order_id
          ? router.push({
              pathname: '/order/[id]/preview',
              params: { id: item.order_id, preview_id: item.source_id, history: 'true' },
            })
          : router.push({ pathname: '/saved-preview', params: { id: item.source_id } })
      }
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 94,
        padding: 12,
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 20,
        backgroundColor: c.surface,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View
        aria-hidden
        style={{ width: 54, height: 66, borderRadius: 12, padding: 4, backgroundColor: c.soft }}
      >
        <StyleLookArt kind={item.garment} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Txt variant="supporting" style={{ fontWeight: '700' }}>
          {item.title}
        </Txt>
        <Txt variant="caption" muted>
          {description}
        </Txt>
        {expiry && (
          <Txt variant="caption" muted>
            {expiry}
          </Txt>
        )}
      </View>
      <Icon name="next" size={18} color={c.muted} />
    </MotionPressable>
  );
}
