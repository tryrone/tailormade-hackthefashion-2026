import React, { useState } from 'react';
import { Image, View } from 'react-native';
import {
  approximateModelDisclosure,
  approximateModelShapesFor,
  approximateModelShapeLabel,
} from '@tailormade/core';
import { useIllustrativeModelPreference } from './useIllustrativeModelPreference';
import { Txt, light as c } from './ui';
import { modelImages } from './illustrativeModelImages';
import { MotionPressable } from './MotionFeedback';
/** Local renders of the actual catalog, with one fixed camera. No live 3D or remote processing. */
export function IllustrativeModelChoices() {
  const { ready, selection, setSelection, accountScoped, storageError } =
    useIllustrativeModelPreference();
  const [details, setDetails] = useState(false);
  const shapes = approximateModelShapesFor(selection.form);
  const label = approximateModelShapeLabel(selection.shape);
  return (
    <View style={{ gap: 12 }}>
      <Txt variant="supporting">
        Choose a picture guide for outfit previews. This does not change your measurements or
        personal details.
      </Txt>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Illustrative form"
        style={{ flexDirection: 'row', gap: 10 }}
      >
        {(['feminine', 'masculine'] as const).map((form) => (
          <MotionPressable
            key={form}
            accessibilityRole="radio"
            accessibilityLabel={`${form === 'feminine' ? 'Feminine' : 'Masculine'} illustrative model`}
            accessibilityState={{ checked: selection.form === form, disabled: !ready }}
            aria-checked={selection.form === form}
            aria-disabled={!ready}
            disabled={!ready}
            onPress={() => {
              if (selection.form !== form) void setSelection({ form, shape: 'standard' });
            }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 52,
              padding: 12,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderRadius: 12,
              borderColor: selection.form === form ? c.ink : c.line,
              backgroundColor: selection.form === form ? c.ink : c.surface,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Txt variant="label" style={{ color: selection.form === form ? c.surface : c.ink }}>
              {form === 'feminine' ? 'Female models' : 'Male models'}
            </Txt>
          </MotionPressable>
        ))}
      </View>
      <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: c.soft }}>
        <Image
          source={modelImages[selection.form][selection.shape]}
          resizeMode="contain"
          accessibilityLabel={`${label}, selected ${selection.form} model`}
          style={{ width: '100%', height: 250 }}
        />
      </View>
      <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
        <Txt variant="section" style={{ fontWeight: '600' }}>
          {label} · Selected
        </Txt>
        <Txt variant="supporting" muted>
          Picture guide · {shapes.indexOf(selection.shape) + 1} of {shapes.length}
        </Txt>
      </View>
      <Txt variant="label">Choose a shape</Txt>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Illustrative shape"
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}
      >
        {shapes.map((shape) => (
          <MotionPressable
            key={shape}
            accessibilityRole="radio"
            accessibilityLabel={`${approximateModelShapeLabel(shape)} illustrative shape`}
            accessibilityState={{ checked: selection.shape === shape, disabled: !ready }}
            aria-checked={selection.shape === shape}
            aria-disabled={!ready}
            disabled={!ready}
            onPress={() => void setSelection({ ...selection, shape })}
            style={({ pressed }) => ({
              width: '47%',
              flexGrow: 1,
              maxWidth: '50%',
              minHeight: 150,
              borderWidth: selection.shape === shape ? 2 : 1,
              borderRadius: 14,
              borderColor: selection.shape === shape ? c.accent : c.line,
              backgroundColor: c.surface,
              padding: 8,
              gap: 6,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Image
              source={modelImages[selection.form][shape]}
              resizeMode="contain"
              accessible={false}
              style={{ width: '100%', height: 116, borderRadius: 8, backgroundColor: c.soft }}
            />
            <Txt variant="supporting" style={{ fontWeight: '600' }}>
              {approximateModelShapeLabel(shape)}
            </Txt>
            <Txt
              variant="supporting"
              style={{ color: selection.shape === shape ? c.accent : c.muted }}
            >
              {selection.shape === shape ? '✓ Selected' : 'Choose'}
            </Txt>
          </MotionPressable>
        ))}
      </View>
      <View style={{ padding: 14, gap: 8, borderRadius: 14, backgroundColor: c.soft }}>
        <Txt variant="label">Picture guide only</Txt>
        <Txt variant="supporting">
          This is not your body or the real fit. Your tailor still needs your measurements.
        </Txt>
        <MotionPressable
          accessibilityRole="button"
          accessibilityState={{ expanded: details }}
          onPress={() => setDetails((value) => !value)}
          style={{ minHeight: 48, justifyContent: 'center' }}
        >
          <Txt variant="supporting" style={{ color: c.accent }}>
            {details ? 'Hide model details' : 'Read model details'}
          </Txt>
        </MotionPressable>
        {details && (
          <Txt variant="supporting" muted>
            {approximateModelDisclosure}
          </Txt>
        )}
      </View>
      <Txt variant="supporting" muted>
        {storageError
          ? 'Device storage is unavailable. This choice is kept for this session only.'
          : accountScoped
            ? 'Saved for this account on this device. Change it any time in My model.'
            : 'This choice is kept for this session. You can change it later in My model.'}
      </Txt>
    </View>
  );
}
