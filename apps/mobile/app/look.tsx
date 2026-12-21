import React from 'react';
import { Image, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../src/state';
import { lookPresentation } from '../src/stylistPresentation';
import { ScreenHeading, TaskSection } from '../src/DesignSystem';
import { Gate } from '../src/Gate';
import { useStylist } from '../src/useStylist';
import { StyleLookArt } from '../src/StyleLookArt';
import { OutfitHeader } from '../src/OutfitUI';
import { Button, Heading, Notice, Page, Txt, useAction, light as c } from '../src/ui';
export default function Look() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { workspace, error, loading, refresh, command } = useStylist(undefined, { lookId: id });
  const { demo } = useApp();
  const action = useAction();
  const look = workspace.looks.find((l) => l.id === id);
  return (
    <Gate>
      <Page refreshing={loading} onRefresh={refresh}>
        <OutfitHeader title="A closer look" fallback="/discover" />
        {error ? (
          <Notice error>{error}</Notice>
        ) : look ? (
          <>
            <View
              style={{
                height: 360,
                backgroundColor: lookPresentation(look).tone,
                borderRadius: 24,
                overflow: 'hidden',
              }}
            >
              {look.image_url ? (
                <Image
                  source={{ uri: look.image_url }}
                  style={{ width: '100%', height: '100%' }}
                  accessibilityLabel={look.title}
                />
              ) : (
                <StyleLookArt kind={look.category} color={lookPresentation(look).color} />
              )}
            </View>
            <ScreenHeading
              title={look.title}
              eyebrow={lookPresentation(look).category}
              subtitle={look.description}
            />
            <Button
              secondary
              title={
                workspace.saved_ids.includes(look.id) ? 'Remove from saved looks' : 'Save this look'
              }
              disabled={demo}
              onPress={() =>
                action.run(() =>
                  command('look_save', {
                    id: look.id,
                    saved: !workspace.saved_ids.includes(look.id),
                  }),
                )
              }
            />
            {!!action.message && <Notice error={action.failed}>{action.message}</Notice>}
            <Button
              title="Make it my own"
              onPress={() =>
                router.push({
                  pathname: '/request',
                  params: { title: look.title, brief: look.description, lookId: look.id },
                })
              }
            />
            <Button
              secondary
              title="Find something like this"
              onPress={() => router.push({ pathname: '/sourcing', params: { look: look.id } })}
            />
            <Button
              secondary
              title="Explore a try-on"
              onPress={() =>
                router.push({ pathname: '/visual-outfit-preview', params: { lookId: look.id } })
              }
            />
          </>
        ) : !loading ? (
          <Notice>This look is unavailable or no longer published.</Notice>
        ) : (
          <Txt muted>Loading your look…</Txt>
        )}
      </Page>
    </Gate>
  );
}
