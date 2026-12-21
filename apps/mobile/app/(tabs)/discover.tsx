import React, { useEffect, useState } from 'react';
import { Image, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Gate } from '../../src/Gate';
import { useApp } from '../../src/state';
import { useStylist } from '../../src/useStylist';
import { StyleLookArt } from '../../src/StyleLookArt';
import { MotionPressable } from '../../src/MotionFeedback';
import {
  ScreenHeading,
  ArtBanner,
  SegmentedLinks,
  SectionHeading,
  EmptyArtwork,
} from '../../src/DesignSystem';
import { lookPresentation, stylistErrorMessage } from '../../src/stylistPresentation';
import { Icon } from '../../src/Icon';
import { fonts } from '../../src/typography';
import { Button, Notice, Page, PreviewNote, Txt, useAction, light as c } from '../../src/ui';
const categories = ['All', 'Occasion wear', 'Everyday favourites', 'Weekend plans', 'Accessories'];
export default function Discover() {
  const { demo } = useApp(),
    params = useLocalSearchParams<{ saved?: string }>();
  const action = useAction();
  const [search, setSearch] = useState(''),
    [saved, setSaved] = useState(params.saved === 'true'),
    [category, setCategory] = useState('All');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const { workspace, loading, error, refresh, loadMore, command } = useStylist(undefined, {
    savedOnly: saved,
    search: debouncedSearch,
    category: category === 'All' ? undefined : category,
  });
  useEffect(() => setSaved(params.saved === 'true'), [params.saved]);
  const looks = demo
    ? workspace.looks.filter(
        (l) =>
          (!saved || workspace.saved_ids.includes(l.id)) &&
          (category === 'All' || lookPresentation(l).category === category) &&
          `${l.title} ${l.description} ${l.category}`.toLowerCase().includes(search.toLowerCase()),
      )
    : workspace.looks;
  return (
    <Gate>
      <Page editorial liquidRefresh={!demo} refreshing={loading} onRefresh={refresh}>
        <ScreenHeading
          title={saved ? 'Your inspiration shelf' : 'Find your next favourite'}
          subtitle={
            saved
              ? `${workspace.saved_ids.length} looks worth coming back to.`
              : 'Good looks. Your kind of style.'
          }
          eyebrow={saved ? 'SAVED LOOKS' : 'THE INSPIRATION EDIT'}
        />
        {!saved && (
          <ArtBanner
            title={'A little colour.\nA lot of you.'}
            eyebrow="THE WEEKEND EDIT"
            action={workspace.looks.length ? 'Explore the look' : 'Start with a photo'}
            onPress={() =>
              workspace.looks.length
                ? router.push({ pathname: '/look', params: { id: workspace.looks[0].id } })
                : router.push('/request')
            }
          />
        )}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 14,
            borderWidth: 1,
            borderColor: c.line,
            borderRadius: 15,
            backgroundColor: c.surface,
            minHeight: 50,
          }}
        >
          <Icon name="search" size={20} color={c.ink} />
          <TextInput
            accessibilityLabel="Search outfit inspiration"
            placeholder="Search looks, garments or occasions"
            placeholderTextColor={c.muted}
            value={search}
            onChangeText={setSearch}
            style={{
              flex: 1,
              minWidth: 0,
              paddingVertical: 13,
              fontFamily: fonts.body,
              fontSize: 14,
              color: c.text,
            }}
          />
        </View>
        <SegmentedLinks
          label="Inspiration view"
          options={[
            { value: 'discover', label: 'Discover' },
            { value: 'saved', label: `Saved ${workspace.saved_ids.length}` },
          ]}
          value={saved ? 'saved' : 'discover'}
          onChange={(v) => setSaved(v === 'saved')}
        />
        {!saved && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {categories.map((value) => (
              <MotionPressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={`Category: ${value}`}
                accessibilityState={{ checked: category === value }}
                aria-checked={category === value}
                onPress={() => setCategory(value)}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: c.line,
                  backgroundColor: category === value ? c.ink : c.surface,
                  justifyContent: 'center',
                }}
              >
                <Txt
                  variant="caption"
                  style={{ color: category === value ? c.surface : c.ink, fontWeight: '700' }}
                >
                  {value}
                </Txt>
              </MotionPressable>
            ))}
          </View>
        )}
        {Boolean(error || action.message) && (
          <Notice error={Boolean(error) || action.failed}>
            {error || stylistErrorMessage({ message: action.message })}
          </Notice>
        )}
        {!!error && <Button secondary title="Retry loading looks" onPress={refresh} />}
        {!saved && <SectionHeading title="The latest looks" />}
        {demo && (
          <Txt variant="caption" muted>
            Illustrated reference looks · fictional collection
          </Txt>
        )}
        {loading && !looks.length && (
          <View accessibilityLabel="Loading inspiration" style={{ gap: 12, marginVertical: 18 }}>
            {[1, 2].map((i) => (
              <View key={i} style={{ height: 90, borderRadius: 20, backgroundColor: c.soft }} />
            ))}
          </View>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 }}>
          {looks.map((l) => {
            const p = lookPresentation(l),
              isSaved = workspace.saved_ids.includes(l.id);
            return (
              <View key={l.id} style={{ width: '48%', minWidth: 0, gap: 7, marginBottom: 20 }}>
                <View
                  style={{
                    height: 210,
                    borderRadius: 20,
                    overflow: 'hidden',
                    backgroundColor: p.tone,
                  }}
                >
                  <MotionPressable
                    accessibilityRole="button"
                    accessibilityLabel={`View ${l.title}`}
                    onPress={() => router.push({ pathname: '/look', params: { id: l.id } })}
                    style={{ width: '100%', height: '100%' }}
                  >
                    {l.image_url ? (
                      <Image
                        source={{ uri: l.image_url }}
                        style={{ width: '100%', height: '100%' }}
                        accessibilityLabel={l.title}
                      />
                    ) : (
                      <StyleLookArt kind={l.category} color={p.color} />
                    )}
                  </MotionPressable>
                  <MotionPressable
                    accessibilityRole="button"
                    accessibilityLabel={`${isSaved ? 'Unsave' : 'Save'} ${l.title}`}
                    accessibilityState={{ selected: isSaved, disabled: demo }}
                    disabled={demo || loading}
                    onPress={() =>
                      action.run(
                        () => command('look_save', { id: l.id, saved: !isSaved }),
                        'Saved looks updated.',
                      )
                    }
                    style={{
                      position: 'absolute',
                      right: 5,
                      top: 5,
                      minWidth: 44,
                      minHeight: 44,
                      borderRadius: 22,
                      backgroundColor: c.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon
                      name="heart"
                      filled={isSaved}
                      size={19}
                      color={isSaved ? c.accent : c.ink}
                    />
                  </MotionPressable>
                </View>
                <Txt variant="caption" muted style={{ fontSize: 10, lineHeight: 15 }}>
                  {p.category}
                </Txt>
                <Txt
                  variant="supporting"
                  style={{ fontWeight: '700', fontSize: 13, lineHeight: 19 }}
                >
                  {l.title}
                </Txt>
              </View>
            );
          })}
        </View>
        {workspace.next_looks && (
          <Button
            secondary
            title="Load more looks"
            disabled={loading}
            onPress={() => loadMore('looks')}
          />
        )}
        {!looks.length && !loading && !error && (
          <EmptyArtwork
            title={
              search || category !== 'All'
                ? 'No looks match just yet.'
                : saved
                  ? 'A home for your favourites.'
                  : 'A little room for inspiration.'
            }
            detail={
              saved
                ? 'Save a look from Explore and find it here.'
                : 'Our studio’s published inspiration will appear here. You can still start with your own photo.'
            }
            action={search || category !== 'All' ? 'Clear filters' : 'Start with my photo'}
            onPress={() =>
              search || category !== 'All'
                ? (setSearch(''), setCategory('All'))
                : router.push('/request')
            }
          />
        )}
        <View style={{ marginVertical: 16 }}>
          <Button
            secondary
            title="Ask us to find an outfit"
            onPress={() => router.push('/sourcing')}
          />
        </View>
        {demo && <PreviewNote role="customer" />}
      </Page>
    </Gate>
  );
}
