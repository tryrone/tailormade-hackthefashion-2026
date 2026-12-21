import React from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Page } from '../../ui';
import { VisualTryOnEditor } from '../../visualTryOn/VisualTryOnEditor';
export default function VisualTryOn() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  return (
    <Page>
      <Stack.Screen options={{ title: 'Local photo styling trial' }} />
      {mode === 'request' ? (
        React.createElement(require('../../dev/VisualRequestFixture').VisualRequestFixture)
      ) : (
        <VisualTryOnEditor />
      )}
    </Page>
  );
}
