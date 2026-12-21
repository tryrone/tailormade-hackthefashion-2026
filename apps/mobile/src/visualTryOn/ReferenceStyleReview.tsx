import React from 'react';
import { View } from 'react-native';
import { Button, Notice, Txt } from '../ui';
import {
  editReferenceStyle,
  matchReferenceStyle,
  reviewReferenceStyle,
  structuralDetails,
  styleVocabulary,
  unknownReferenceStyle,
  validReferenceStyle,
  type ReferenceStyle,
  type StyleCategory,
  type StyleVariant,
} from './referenceStyle';

export function ReferenceStyleReview({
  referenceHash,
  value,
  onChange,
  variants,
}: {
  referenceHash: string;
  value: ReferenceStyle | null;
  onChange: (value: ReferenceStyle) => void;
  variants: readonly StyleVariant[];
}) {
  const current =
    value && validReferenceStyle(value) && value.referenceHash === referenceHash ? value : null;
  const match = current ? matchReferenceStyle(current, referenceHash, variants) : null;
  const vocabulary: Record<string, readonly string[]> | null = current
    ? styleVocabulary[current.category]
    : null;
  return (
    <View style={{ gap: 12 }}>
      <Txt>
        Describe this reference. No automatic image interpretation has run. Choose only what you can
        see; keep covered details unknown.
      </Txt>
      <Txt>Garment category</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(styleVocabulary) as StyleCategory[]).map((category) => (
          <Button
            key={category}
            title={`${current?.category === category ? '✓ ' : ''}${category}`}
            secondary
            onPress={() => onChange(unknownReferenceStyle(referenceHash, category))}
          />
        ))}
      </View>
      {current && vocabulary ? (
        <>
          {Object.entries(vocabulary).map(([key, choices]) => (
            <View key={key} style={{ gap: 6 }}>
              <Txt>
                {key}: {current.features[key].value ?? 'unknown'}
              </Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {[null, ...choices].map((choice) => (
                  <Button
                    key={choice ?? 'unknown'}
                    secondary
                    title={`${current.features[key].value === choice ? '✓ ' : ''}${choice ?? 'Unknown'}`}
                    onPress={() =>
                      onChange(editReferenceStyle(current, { kind: 'feature', key, value: choice }))
                    }
                  />
                ))}
              </View>
            </View>
          ))}
          <Txt>
            Special visible construction:{' '}
            {current.structures === null
              ? 'unknown'
              : current.structures.length
                ? current.structures.join(', ')
                : 'none identified'}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button
              title="Unknown construction"
              secondary
              onPress={() =>
                onChange(editReferenceStyle(current, { kind: 'structures', value: null }))
              }
            />
            <Button
              title="None visible"
              secondary
              onPress={() =>
                onChange(editReferenceStyle(current, { kind: 'structures', value: [] }))
              }
            />
            {structuralDetails.map((detail) => (
              <Button
                key={detail}
                secondary
                title={`${current.structures?.includes(detail) ? '✓ ' : ''}${detail}`}
                onPress={() =>
                  onChange(
                    editReferenceStyle(current, {
                      kind: 'structures',
                      value: current.structures?.includes(detail)
                        ? current.structures.filter((d) => d !== detail)
                        : [...(current.structures ?? []), detail],
                    }),
                  )
                }
              />
            ))}
          </View>
          <Button
            title={current.reviewed ? 'Description reviewed' : 'Confirm this description'}
            disabled={match?.status === 'needs-details' || current.reviewed}
            onPress={() => onChange(reviewReferenceStyle(current, referenceHash))}
          />
          <Notice>
            {match?.status === 'needs-details'
              ? `Still unknown: ${match.unresolved.join(', ')}. Keep the original reference; no preview is assumed.`
              : match?.status === 'needs-review'
                ? 'Review this description against the photo. Edits will require a new review.'
                : match?.status === 'style-match-only'
                  ? 'A style-only engineering match exists. It is not approved for customer try-on.'
                  : match?.status === 'no-style-match'
                    ? 'No matching local preview yet. Your original reference remains usable for your tailor.'
                    : 'The description or catalogue is incompatible; no preview is selected.'}
          </Notice>
        </>
      ) : (
        <Notice>
          Select the garment category to start. No previous photo description will be reused.
        </Notice>
      )}
    </View>
  );
}
