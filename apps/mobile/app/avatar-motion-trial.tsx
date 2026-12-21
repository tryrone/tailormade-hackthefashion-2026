import React, { useState } from 'react';
import { View } from 'react-native';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import {
  approximateModelShapesFor,
  approximateModelShapeLabel,
  type ApproximateModelForm,
  type ApproximateModelShape,
} from '@tailormade/core';
import { motionPreviewEnabled } from '../src/avatarMotion/enabled';
import { initialMotionSelection } from '../src/avatarMotion/selection';
import { AdultAvatarMotionPreview } from '../src/AdultAvatarMotionPreview';
import { Button, Disclosure, Page, Segmented, Txt } from '../src/ui';
export default function AvatarMotionTrial() {
  const params = useLocalSearchParams<{ form?: string; shape?: string }>();
  const initial = initialMotionSelection(params.form, params.shape);
  const [form, setForm] = useState<ApproximateModelForm>(initial.form);
  const [shape, setShape] = useState<ApproximateModelShape>(initial.shape);
  const [choosing, setChoosing] = useState(false);
  if (!motionPreviewEnabled) return <Redirect href="/auth?entry=signin" />;
  return (
    <Page>
      <Stack.Screen options={{ title: 'Model movement preview' }} />
      <Txt variant="caption">
        Optional local illustration. Nothing is uploaded or saved. This is a visual preview, never a
        fit guarantee.
      </Txt>
      <Disclosure
        title={`${form === 'feminine' ? 'Feminine' : 'Masculine'} · ${approximateModelShapeLabel(shape)}`}
        expanded={choosing}
        onExpandedChange={setChoosing}
      >
        <Segmented
          label="Model form"
          options={['feminine', 'masculine'] as const}
          value={form}
          onChange={(value) => {
            setForm(value);
            setShape('standard');
          }}
        />
        <View style={{ gap: 8 }}>
          {approximateModelShapesFor(form).map((value) => (
            <Button
              secondary
              key={value}
              title={(value === shape ? 'Selected: ' : '') + approximateModelShapeLabel(value)}
              onPress={() => {
                setShape(value);
                setChoosing(false);
              }}
            />
          ))}
        </View>
      </Disclosure>
      <AdultAvatarMotionPreview key={form + shape} form={form} shape={shape} />
    </Page>
  );
}
