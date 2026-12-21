import React from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { OutfitPreview } from '../../OutfitPreview';
import { Heading, Page, Txt } from '../../ui';

export default function GarmentTrial() {
  const { dress } = useLocalSearchParams<{ dress?: string }>();
  const fixture: typeof import('../../dev/garmentFixture') =
    dress === 'true' ? require('../../dev/dressFixture') : require('../../dev/garmentFixture');
  return (
    <Page>
      <Stack.Screen options={{ title: 'Garment trial' }} />
      <Heading>Generated garment trial</Heading>
      <Txt>
        Engineering validation of an illustrative garment asset. This screen does not submit a
        request or change your saved measurements.
      </Txt>
      <OutfitPreview value={fixture.snapshot} referenceGarment={fixture.garment} />
      <Txt>
        Customer previews become available only after server validation. This development fixture
        does not publish an order result.
      </Txt>
    </Page>
  );
}
