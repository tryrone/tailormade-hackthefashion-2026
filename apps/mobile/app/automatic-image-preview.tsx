import React from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AutomaticImagePreview } from '../src/AutomaticImagePreview';
import { Page } from '../src/ui';

export default function AutomaticImagePreviewRoute() {
  const params = useLocalSearchParams<{ synthetic?: string }>();
  const synthetic =
    __DEV__ && process.env.EXPO_PUBLIC_LOCAL_ONLY_PREVIEW === 'true' && params.synthetic === '1';
  return (
    <Page>
      <Stack.Screen options={{ title: 'Automatic image preview' }} />
      <AutomaticImagePreview synthetic={synthetic} />
    </Page>
  );
}
