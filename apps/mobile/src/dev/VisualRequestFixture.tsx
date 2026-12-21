// Synthetic local flow fixture only. No account, server request, upload or order mutation.
import React, { useState } from 'react';
import { Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Button, Heading, Txt } from '../ui';
import { LocalStylingEntry } from '../visualTryOn/LocalStylingEntry';
import { customerAvatar, engineeringAvatar } from '../visualTryOn/body';
export function VisualRequestFixture() {
  const [reference, setReference] = useState<ImagePicker.ImagePickerAsset>();
  const profile = {
    id: 'synthetic-customer',
    name: 'Synthetic QA',
    maker_status: 'none' as const,
    reminders: false,
    gender: 'female' as const,
    body_form: 'feminine' as const,
  };
  const measurement = {
    id: 'synthetic-170cm-body',
    body_form: 'feminine' as const,
    source: 'synthetic',
    confirmed_at: '2026-11-03',
    values_cm: {
      ...engineeringAvatar.snapshot.measurements,
      height: 170,
      chest: 96,
      waist: 80,
      abdomen: 86,
      hip: 102,
      neck: 36,
      shoulder: 40,
      upperArm: 29,
      back: 42,
    },
  };
  return (
    <>
      <Heading>Synthetic request preview fixture</Heading>
      <Txt>
        Development-only test of original-reference preservation and a smaller supported body. This
        is not a real customer or an order submission.
      </Txt>
      <Button
        title="Choose fixture reference"
        onPress={async () => {
          const picked = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.85,
          });
          if (!picked.canceled) setReference(picked.assets[0]);
        }}
      />
      {reference ? (
        <>
          <Image
            accessibilityLabel="Unchanged fixture reference"
            source={{ uri: reference.uri }}
            style={{ width: 180, height: 240 }}
            resizeMode="contain"
          />
          <LocalStylingEntry
            {...customerAvatar(profile, measurement, 'dress')}
            reference={reference}
          />
        </>
      ) : null}
    </>
  );
}
