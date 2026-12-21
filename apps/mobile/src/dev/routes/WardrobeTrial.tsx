import React, { useState } from 'react';
import { Stack, router } from 'expo-router';
import { WardrobePreview } from '../../visualTryOn/WardrobePreview';
import { Button, Heading, Notice, Page, Txt } from '../../ui';
import { wardrobeRegistry, wardrobeProblem } from '../../visualTryOn/wardrobe';
export default function WardrobeTrial() {
  const [slot, setSlot] = useState<'top' | 'bottom'>('top');
  const [grid, setGrid] = useState(false);
  const candidate =
    slot === 'top'
      ? require('../../visualTryOn/top-candidate.generated.json')
      : require('../../visualTryOn/bottom-candidate.generated.json');
  const item = wardrobeRegistry.templates.find((t) => t.id === candidate.id)!;
  return (
    <Page>
      <Stack.Screen options={{ title: 'Owned wardrobe candidates' }} />
      <Heading>Separate template candidates</Heading>
      <Button
        title="Describe a reference and inspect sleeve studies"
        secondary
        onPress={() => router.push('/reference-style-trial')}
      />
      <Txt>
        Development inspection on one synthetic masculine body. These projected-UV assets have no
        approved customer fit, photo quality or layered clearance. This screen does not modify an
        order or your avatar.
      </Txt>
      <Button title="Inspect top candidate" secondary onPress={() => setSlot('top')} />
      <Button title="Inspect bottom candidate" secondary onPress={() => setSlot('bottom')} />
      <Button
        title={grid ? 'Hide synthetic UV grid' : 'Show synthetic UV grid'}
        secondary
        onPress={() => setGrid((v) => !v)}
      />
      <Txt>
        The grid is synthetic texture diagnostics, not a reconstructed photograph. The back remains
        plain.
      </Txt>
      <Txt>Selected candidate: {slot === 'top' ? 'Polo top' : 'Trousers'}</Txt>
      <Notice>
        {wardrobeProblem([{ templateId: item.id, assetHash: item.assetHash }], item.body)}
      </Notice>
      <WardrobePreview snapshot={candidate.snapshot} base64={candidate.base64} grid={grid} />
    </Page>
  );
}
