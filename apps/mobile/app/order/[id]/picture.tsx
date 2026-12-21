import React from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Gate } from '../../../src/Gate';
import { Page } from '../../../src/ui';
import { useApp } from '../../../src/state';
import { RequestPicturePreview } from '../../../src/RequestPicturePreview';

export default function RequestPictureRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, demo } = useApp();
  return (
    <Gate>
      <Page task>
        <Stack.Screen options={{ title: 'Preview outfit', headerShown: false }} />
        <RequestPicturePreview key={`${session?.user.id}:${id}:${demo}`} orderId={id} />
      </Page>
    </Gate>
  );
}
