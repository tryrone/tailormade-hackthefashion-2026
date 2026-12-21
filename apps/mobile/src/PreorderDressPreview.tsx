import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { FullscreenModal } from './FullscreenModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ImagePickerAsset } from 'expo-image-picker';
import { useApp } from './state';
import { AutomaticImagePreview } from './AutomaticImagePreview';
import { automaticImageIdentity } from './automaticImageIdentity';
import { OutfitRow } from './OutfitUI';
import { Button, Notice, Txt, light as c } from './ui';
import { preparePhoto } from './visualTryOn/preparePhoto';
import type { PreparedPhoto } from './visualTryOn/photo';

export function PreorderDressPreview({ reference }: { reference: ImagePickerAsset }) {
  const { data, session, demo } = useApp();
  const identity = automaticImageIdentity(data, session?.user.id, demo);
  const ownerReady = demo || (!!session && data?.profile.id === session.user.id);
  const [opened, setOpened] = useState<{
    photo: PreparedPhoto & { localIdentity: string };
    reference: ImagePickerAsset;
  } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState('');
  const epoch = useRef(0);
  const opening = useRef(false);
  const current = useRef({ identity, reference });
  current.current = { identity, reference };
  const close = useCallback(() => {
    epoch.current++;
    opening.current = false;
    setOpened(null);
    setPreparing(false);
    setError('');
  }, []);
  useEffect(() => {
    close();
    return () => {
      epoch.current++;
    };
  }, [identity, reference, close]);
  // Returning through Back/Forward must not revive an old image, consent or in-flight preparation.
  useFocusEffect(useCallback(() => close, [close]));

  async function open() {
    if (!ownerReady || opening.current || preparing || opened) return;
    opening.current = true;
    const n = ++epoch.current;
    const selected = reference;
    const binding = identity;
    const isCurrent = () =>
      n === epoch.current &&
      current.current.identity === binding &&
      current.current.reference === selected;
    setPreparing(true);
    setError('');
    try {
      // Normalize the exact locally selected file before opening. No URL, storage or upload handoff.
      const photo = await preparePhoto(selected);
      if (isCurrent())
        setOpened({ photo: { ...photo, localIdentity: binding }, reference: selected });
    } catch {
      if (isCurrent())
        setError('This local photo could not be prepared. Choose the reference again and retry.');
    } finally {
      if (isCurrent()) {
        opening.current = false;
        setPreparing(false);
      }
    }
  }

  const active =
    ownerReady && opened?.photo.localIdentity === identity && opened.reference === reference
      ? opened
      : null;
  return (
    <>
      <Button
        secondary
        title={preparing ? 'Preparing dress preview…' : 'Visual preview of this dress'}
        disabled={!ownerReady || preparing || !!active}
        onPress={() => void open()}
      />
      <Txt muted variant="supporting">
        See a visual preview on a standard model, not your measured body. No delivery address is
        needed. Opening the preview does not upload your photo or start generation.
      </Txt>
      {error ? <Notice>{error}</Notice> : null}
      {active ? (
        <FullscreenModal onRequestClose={close}>
          <SafeAreaView
            edges={['top', 'right', 'bottom', 'left']}
            style={{ flex: 1, backgroundColor: c.bg }}
          >
            <ScrollView
              contentInsetAdjustmentBehavior="never"
              automaticallyAdjustContentInsets={false}
              automaticallyAdjustKeyboardInsets
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{
                padding: 16,
                gap: 16,
                maxWidth: 720,
                width: '100%',
                alignSelf: 'center',
              }}
            >
              <OutfitRow title="Close preview" icon="close" onPress={close} />
              <View style={{ gap: 16 }}>
                <AutomaticImagePreview
                  key={identity}
                  mode="approximate-model"
                  initialReference={active.photo}
                />
              </View>
            </ScrollView>
          </SafeAreaView>
        </FullscreenModal>
      ) : null}
    </>
  );
}
