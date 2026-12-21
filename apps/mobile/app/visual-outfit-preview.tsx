import { OutfitHeader } from '../src/OutfitUI';
import React from 'react';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { motionPreviewEnabled } from '../src/avatarMotion/enabled';
import { AutomaticImagePreview } from '../src/AutomaticImagePreview';
import { Button, Page, Notice } from '../src/ui';
import { useIllustrativeModelPreference } from '../src/useIllustrativeModelPreference';
import { configured } from '../src/client';
import { useApp } from '../src/state';
import { useStylist } from '../src/useStylist';
export default function VisualOutfitPreviewRoute() {
  const { lookId } = useLocalSearchParams<{ lookId?: string }>();
  const { workspace, error } = useStylist(undefined, { lookId });
  const look = lookId ? workspace.looks.find((item) => item.id === lookId) : undefined;
  const model = useIllustrativeModelPreference();
  const { session, demo } = useApp();
  return (
    <Page>
      <Stack.Screen options={{ title: 'Visual outfit preview', headerShown: false }} />
      <OutfitHeader title="" fallback="/account" />
      {configured && !session && !demo ? (
        <Button
          secondary
          title="Sign in for visual previews"
          onPress={() =>
            router.push({
              pathname: '/auth',
              params: { entry: 'signin', returnTo: 'visual-outfit-preview' },
            })
          }
        />
      ) : null}
      {lookId && (
        <Notice>
          {error ||
            (look
              ? `Inspired by ${look.title}. Choose a reference photo below, then review the processing consent.`
              : 'This inspiration is unavailable. You can still choose your own reference photo.')}
        </Notice>
      )}
      <AutomaticImagePreview
        key={lookId || 'own-reference'}
        mode="approximate-model"
        modelAction={
          motionPreviewEnabled ? (
            <Button
              secondary
              title="Explore model movement"
              disabled={!model.ready}
              onPress={() =>
                router.push({
                  pathname: '/avatar-motion-trial',
                  params: { form: model.selection.form, shape: model.selection.shape },
                })
              }
            />
          ) : null
        }
      />
    </Page>
  );
}
