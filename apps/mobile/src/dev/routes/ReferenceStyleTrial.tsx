import React, { useEffect, useRef, useState } from 'react';
import { Image } from 'react-native';
import { Stack } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Button, Heading, Notice, Page, Txt } from '../../ui';
import { preparePhoto } from '../../visualTryOn/preparePhoto';
import { ReferenceStyleReview } from '../../visualTryOn/ReferenceStyleReview';
import {
  matchReferenceStyle,
  type ReferenceStyle,
  type StyleVariant,
} from '../../visualTryOn/referenceStyle';
import type { PreparedPhoto } from '../../visualTryOn/photo';
import { ReferencePanelEditor } from '../../dev/ReferencePanelEditor';
import trial from '../../dev/reference-family-trial.generated.json';
import {
  resolveFamilySelection,
  familyIdentityKey,
  type FamilyCatalogue,
} from '../../visualTryOn/referenceFamily';
import { panelEdits } from '../../visualTryOn/panelDraftStorage';
import { useApp } from '../../state';

const catalogue = trial as FamilyCatalogue;
const variants: StyleVariant[] = catalogue.tops.map(
  ({ id, assetHash, category, features, structures }) => ({
    id,
    assetHash,
    category: category as 'top',
    features,
    structures: structures as [],
  }),
);
export default function ReferenceStyleTrial() {
  const [photo, setPhoto] = useState<(PreparedPhoto & { owner: string }) | null>(null),
    [description, setDescription] = useState<ReferenceStyle | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const selection = useRef(0);
  const [bodyId, setBodyId] = useState('source'),
    [paired, setPaired] = useState(false);
  const { session } = useApp();
  const owner = session?.user.id ?? 'development';
  useEffect(() => {
    panelEdits.allow(owner);
    selection.current++;
    setPhoto(null);
    setDescription(null);
    setBusy(false);
    setError('');
    setBodyId('source');
    setPaired(false);
    return () => {
      selection.current++;
    };
  }, [owner]);
  async function choose() {
    const token = ++selection.current;
    setBusy(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        base64: false,
        exif: false,
      });
      if (result.canceled || token !== selection.current) return;
      const next = await preparePhoto(result.assets[0]);
      if (token !== selection.current) return;
      setPhoto({ ...next, owner });
      setDescription(null);
    } catch (e) {
      if (token === selection.current)
        setError(e instanceof Error ? e.message : 'Reference could not be prepared locally.');
    } finally {
      if (token === selection.current) setBusy(false);
    }
  }
  const match =
    photo && photo.owner === owner && description
      ? matchReferenceStyle(
          description,
          photo.metadata.sourceHash,
          variants.filter((v) => catalogue.tops.find((t) => t.id === v.id)?.bodyId === bodyId),
        )
      : null;
  return (
    <Page>
      <Stack.Screen options={{ title: 'Reference style development trial' }} />
      <Heading>Describe this reference</Heading>
      <Txt>
        Choose a known synthetic body for this engineering study. Your saved avatar is unchanged.
      </Txt>
      {catalogue.bodies.map((b) => (
        <Button
          key={b.id}
          secondary
          title={`${bodyId === b.id ? '✓ ' : ''}${b.id}`}
          onPress={() => {
            setBodyId(b.id);
            setPaired(false);
          }}
        />
      ))}
      <Button
        title={paired ? 'Inspect top only' : 'Include qualified neutral trousers'}
        secondary
        onPress={() => setPaired((p) => !p)}
      />
      <Txt>
        Local manual review trial. The photo is not analysed automatically or uploaded. You may
        explicitly save panel-edit metadata; image bytes are not saved here. No order or customer
        avatar is changed.
      </Txt>
      <Button
        title={busy ? 'Preparing reference…' : photo ? 'Replace reference' : 'Choose reference'}
        disabled={busy}
        onPress={() => void choose()}
      />
      {error ? <Notice>{error}</Notice> : null}
      {photo && photo.owner === owner && !busy ? (
        <>
          <Image
            source={{ uri: photo.data }}
            style={{ width: '100%', height: 280, resizeMode: 'contain' }}
            accessibilityLabel="Current reference for manual style review"
          />
          <Txt>
            Reference {photo.metadata.sourceHash.slice(0, 12)}. A replacement clears every
            description and review.
          </Txt>
          <ReferenceStyleReview
            key={photo.metadata.sourceHash}
            referenceHash={photo.metadata.sourceHash}
            value={description}
            onChange={setDescription}
            variants={variants.filter(
              (v) => catalogue.tops.find((t) => t.id === v.id)?.bodyId === bodyId,
            )}
          />
          {match?.status === 'style-match-only' ? (
            <>
              <Notice>
                Disabled owned garments on the selected synthetic masculine body. Manually assign
                visible photo regions below; no automatic interpretation or accurate fit is claimed.
                Drag the study to rotate.
              </Notice>
              {match.candidates.map((v) => {
                const bottomId = paired
                  ? catalogue.bottoms.find((b) => b.bodyId === bodyId)?.id
                  : null;
                const bundle =
                  bottomId === undefined
                    ? null
                    : resolveFamilySelection(catalogue, bodyId, v.id, v.assetHash, bottomId);
                return bundle ? (
                  <ReferencePanelEditor
                    key={owner + photo.metadata.sourceHash + familyIdentityKey(bundle.identity)}
                    bundle={bundle}
                    owner={owner}
                    photo={photo}
                  />
                ) : (
                  <Notice key={v.id}>
                    This exact body, garment or pair is unsupported. No substitute was selected.
                  </Notice>
                );
              })}
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
