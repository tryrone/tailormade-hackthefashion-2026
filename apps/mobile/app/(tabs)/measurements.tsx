import { submissionLoading } from '../../src/submissionLoading';
import {
  ScreenHeading,
  ArtBanner,
  Shortcut,
  SectionHeading,
  TaskSection,
} from '../../src/DesignSystem';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import {
  measurements,
  fromCm,
  validateMeasurements,
  type MeasurementKey,
  type MeasurementValues,
  type Unit,
} from '@tailormade/core';
import { Gate } from '../../src/Gate';
import { useApp } from '../../src/state';
import { fonts, typeScale } from '../../src/typography';
import { BodyGuide } from '../../src/BodyGuide';
import { ProfileHeader, TextLink } from '../../src/ProfileUI';
import { Sheet } from '../../src/Sheet';
import {
  applyMeasurementEntry,
  measurementEntryText,
  measurementKeys as keys,
  measurementSources as sources,
  readMeasurementEntry,
} from '../../src/measurementEntry';
import {
  BackButton,
  Button,
  PreviewNote,
  PageTitle,
  Notice,
  Page,
  Txt,
  light as c,
} from '../../src/ui';

export default function Measurements() {
  const { data, demo } = useApp();
  // A different account never inherits numbers or an in-flight save result from this screen.
  return (
    <Gate>
      {data && <MeasurementJourney key={`${demo ? 'sample' : 'account'}:${data.profile.id}`} />}
    </Gate>
  );
}

function MeasurementJourney() {
  const { data, command, demo } = useApp();
  const [values, setValues] = useState<MeasurementValues>(() => ({
    ...data?.measurement?.values_cm,
  }));
  const [unit, setUnit] = useState<Unit>('cm');
  const [source, setSource] = useState(data?.measurement?.source || 'own_tailor');
  const [selected, setSelected] = useState<MeasurementKey>('height');
  const [text, setText] = useState(() => measurementEntryText(values, 'height', 'cm'));
  const [back, setBack] = useState(false);
  const [screen, setScreen] = useState<'overview' | 'entry' | 'review' | 'saved'>('overview');
  const [sheet, setSheet] = useState<'source' | 'guide' | ''>('');
  const [fromReview, setFromReview] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);
  const [savedElsewhere, setSavedElsewhere] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const entryEdited = useRef(false);
  const dirty = useRef(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const input = useRef<TextInput>(null);
  const snapshot = useRef(data?.measurement?.id);
  const gender = data?.profile.gender;
  const form = gender === 'female' ? 'feminine' : 'masculine';
  const position = keys.indexOf(selected);
  const count = keys.filter((key) => values[key] !== undefined).length;
  const savedCount = keys.filter((key) => data?.measurement?.values_cm[key] !== undefined).length;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (snapshot.current === data?.measurement?.id) return;
    snapshot.current = data?.measurement?.id;
    // Background refresh must not replace somebody's unfinished entry.
    if (dirty.current || inFlight.current) {
      if (!inFlight.current) setSavedElsewhere(true);
      return;
    }
    const next = { ...data?.measurement?.values_cm };
    setValues(next);
    entryEdited.current = false;
    setText(measurementEntryText(next, selected, unit));
    setSource(data?.measurement?.source || 'own_tailor');
  }, [data?.measurement?.id, selected, unit]);

  const markChanged = () => {
    dirty.current = true;
    setChanged(true);
    setSaveError(false);
  };
  const checkEntry = () => {
    const result = entryEdited.current
      ? readMeasurementEntry(selected, text, unit)
      : {
          error: validateMeasurements(
            values[selected] === undefined ? {} : { [selected]: values[selected] },
          )[0],
        };
    if (result.error) {
      setError(result.error);
      AccessibilityInfo.announceForAccessibility(result.error);
      input.current?.focus();
      return false;
    }
    setError('');
    return true;
  };
  const openEntry = (key: MeasurementKey, review = false) => {
    if (inFlight.current) return;
    Keyboard.dismiss();
    setSelected(key);
    entryEdited.current = false;
    setText(measurementEntryText(values, key, unit));
    setError('');
    setFromReview(review);
    setScreen('entry');
    AccessibilityInfo.announceForAccessibility(
      `${measurements[key][0]}. Measurement ${keys.indexOf(key) + 1} of ${keys.length}.`,
    );
  };
  const openReview = () => {
    if (inFlight.current) return;
    if (screen === 'entry' && !checkEntry()) return;
    Keyboard.dismiss();
    setScreen('review');
    setFromReview(false);
    AccessibilityInfo.announceForAccessibility(
      'Check your measurements. Nothing is saved until you tap Confirm and save measurements.',
    );
  };
  const openOverview = () => {
    if (inFlight.current || (screen === 'entry' && !checkEntry())) return;
    Keyboard.dismiss();
    setScreen('overview');
  };
  const advance = () => {
    if (inFlight.current || !checkEntry()) return;
    if (fromReview || position === keys.length - 1) openReview();
    else openEntry(keys[position + 1]);
  };
  const save = async () => {
    if (inFlight.current || demo) return;
    const errors = validateMeasurements(values);
    if (errors.length) {
      setError(errors[0]);
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setSaveError(false);
    setError('');
    // Copy this exact review. Editing and duplicate submission are blocked while saving.
    const submitted = { ...values };
    try {
      await submissionLoading.run('Saving your measurements…', () =>
        command('measurements', { values_cm: submitted, source, body_form: form, gender }),
      );
      if (!mounted.current) return;
      dirty.current = false;
      setChanged(false);
      setSavedElsewhere(false);
      setScreen('saved');
      AccessibilityInfo.announceForAccessibility('Measurements saved and confirmed.');
    } catch {
      if (mounted.current) {
        setSaveError(true);
        AccessibilityInfo.announceForAccessibility(
          'We could not confirm the save. Your entries are still here.',
        );
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  if (screen === 'overview')
    return (
      <Page editorial>
        <ScreenHeading
          title="Your fit passport"
          subtitle="One place for the details that make it yours."
          eyebrow="MY FIT"
        />
        <ArtBanner
          pose="fit"
          tone="mint"
          title="Made around you."
          eyebrow="MEASUREMENT NOTEBOOK"
          detail={`${savedCount} saved measurements${data?.measurement ? ' · Ready for a check' : ''}`}
        />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Shortcut
            title="Update my fit"
            detail="Guided, one step at a time"
            icon="fit"
            onPress={() => openEntry(keys[0])}
          />
          <Shortcut
            title="Style previews"
            detail="Ideas you’ve explored"
            icon="eye"
            tone="peach"
            onPress={() => router.push('/style-previews')}
          />
        </View>
        {changed && (
          <Notice tone="warning">
            Changes are not saved yet. The numbers below include your draft edits. Review and save
            them before leaving.
          </Notice>
        )}
        {savedElsewhere && (
          <Notice>
            Saved measurements have changed. Your entries here have not changed. Check them before
            saving.
          </Notice>
        )}
        <SectionHeading
          title={changed ? 'Your draft measurements' : 'Your measurements'}
          action="Review all"
          onPress={openReview}
        />
        <TaskSection>
          {keys.slice(0, 6).map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${measurements[key][0]}`}
              onPress={() => openEntry(key)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                borderBottomWidth: 1,
                borderColor: c.line,
                paddingVertical: 12,
              }}
            >
              <Txt variant="supporting" style={{ flex: 1 }}>
                {measurements[key][0]}
              </Txt>
              <Txt variant="supporting" style={{ fontWeight: '700' }}>
                {values[key] === undefined ? 'Not added' : `${fromCm(values[key]!, unit)} ${unit}`}
              </Txt>
              <Txt style={{ color: c.accent }}>→</Txt>
            </Pressable>
          ))}
        </TaskSection>
        <Button
          secondary={!changed}
          title={changed ? 'Review and save changes' : 'See all 19 measurements'}
          onPress={openReview}
        />
        <TextLink title="Choose a model" onPress={() => router.push('/models')} />
        <Notice>
          Keep your tape measurements current. A picture guide is not your body or a fit prediction.
        </Notice>
        {demo && <PreviewNote role="customer" />}
      </Page>
    );

  return (
    <Page
      editorial
      task
      footer={
        screen === 'entry' ? (
          <Button
            title={
              fromReview
                ? 'Back to review'
                : position === keys.length - 1
                  ? 'Review measurements'
                  : 'Next measurement'
            }
            icon={fromReview ? 'back' : undefined}
            onPress={advance}
          />
        ) : undefined
      }
      resetKey={screen === 'entry' ? position : keys.length + (screen === 'saved' ? 1 : 0)}
    >
      <BackButton showLabel label="Back to My fit" disabled={saving} onPress={openOverview} />
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginVertical: 12,
        }}
      >
        {saving ? (
          <Txt variant="supporting" muted>
            My fit passport
          </Txt>
        ) : (
          <TextLink title="My fit passport" onPress={openOverview} />
        )}
        <Txt variant="caption" muted>
          {screen === 'entry'
            ? `${position + 1} of ${keys.length}`
            : screen === 'review'
              ? 'Review'
              : 'Saved'}
        </Txt>
      </View>
      {screen === 'entry' && (
        <View style={{ flexDirection: 'row', gap: 3, marginBottom: 16 }}>
          {keys.map((key, i) => (
            <View
              key={key}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 3,
                backgroundColor: i <= position ? c.accent : c.line,
              }}
            />
          ))}
        </View>
      )}
      <PageTitle>
        {screen === 'entry'
          ? measurements[selected][0]
          : screen === 'review'
            ? 'A good fit starts here'
            : 'Measurements saved'}
      </PageTitle>

      {screen === 'saved' ? (
        <View style={{ gap: 14, marginTop: 16 }}>
          <Notice tone="success">Your measurements are saved and confirmed.</Notice>
          <Txt>
            {count} of {keys.length} measurements added. You can add the others later.
          </Txt>
          <Txt muted>
            Before sending an outfit request, check that your measurements are still correct. Each
            outfit needs different measurements.
          </Txt>
          <Button title="Done" onPress={() => router.navigate('/(tabs)')} />
          <TextLink title="Check or change measurements" onPress={() => setScreen('review')} />
        </View>
      ) : (
        <>
          {screen === 'entry' ? (
            <View style={{ gap: 12, marginTop: 12 }}>
              <View
                style={{
                  backgroundColor: c.soft,
                  borderRadius: 25,
                  padding: 12,
                  overflow: 'hidden',
                }}
              >
                <BodyGuide
                  compact
                  selected={selected}
                  form={form}
                  back={back}
                  onView={setBack}
                  active={!sheet}
                />
              </View>
              <Txt variant="supporting">{measurements[selected][1]}</Txt>
              <TaskSection>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <Txt variant="supporting" style={{ fontWeight: '700' }}>
                    Your measurement
                  </Txt>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {(['cm', 'in'] as const).map((option) => (
                      <Pressable
                        key={option}
                        accessibilityRole="radio"
                        accessibilityLabel={`Entry unit: ${option === 'cm' ? 'Centimetres (cm)' : 'Inches (in)'}`}
                        accessibilityState={{ checked: unit === option, disabled: saving }}
                        disabled={saving}
                        aria-checked={unit === option}
                        onPress={() => {
                          if (inFlight.current || option === unit || !checkEntry()) return;
                          setUnit(option);
                          entryEdited.current = false;
                          setText(measurementEntryText(values, selected, option));
                        }}
                        style={{
                          minHeight: 48,
                          padding: 12,
                          borderRadius: 24,
                          borderWidth: 1,
                          borderColor: unit === option ? c.accent : c.line,
                          backgroundColor: unit === option ? c.ink : c.surface,
                        }}
                      >
                        <Txt
                          variant="supporting"
                          style={{ color: unit === option ? c.surface : c.ink, fontWeight: '700' }}
                        >
                          {option}
                        </Txt>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <View style={{ gap: 4 }}>
                  <Txt variant="supporting">
                    Enter {measurements[selected][0].toLowerCase()} in{' '}
                    {unit === 'cm' ? 'centimetres' : 'inches'}
                  </Txt>
                  <TextInput
                    ref={input}
                    allowFontScaling
                    maxFontSizeMultiplier={0}
                    accessibilityLabel={`${measurements[selected][0]} (${unit})`}
                    accessibilityHint="Enter the number shown on your measuring tape."
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                    placeholder="Enter number"
                    placeholderTextColor={c.muted}
                    value={text}
                    editable={!saving}
                    onChangeText={(entry) => {
                      if (inFlight.current) return;
                      setText(entry);
                      entryEdited.current = true;
                      markChanged();
                      setError('');
                      const parsed = readMeasurementEntry(selected, entry, unit);
                      if (!parsed.error)
                        setValues((previous) =>
                          applyMeasurementEntry(previous, selected, parsed.value),
                        );
                    }}
                    style={{
                      fontFamily: fonts.body,
                      ...typeScale.title,
                      color: c.ink,
                      backgroundColor: c.surface,
                      borderWidth: 1,
                      borderColor: error ? c.danger : c.line,
                      borderRadius: 12,
                      padding: 14,
                      minHeight: 56,
                      width: '100%',
                    }}
                  />
                  {Boolean(error) && <Notice error>{error}</Notice>}
                </View>
              </TaskSection>
              {!text.trim() && !fromReview && (
                <Txt variant="caption" muted>
                  No number yet? You can leave it blank and continue. Add it later when you know it.
                </Txt>
              )}
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                {position > 0 && (
                  <BackButton
                    showLabel
                    label="Previous measurement"
                    onPress={() => {
                      if (checkEntry()) openEntry(keys[position - 1], fromReview);
                    }}
                  />
                )}
                <TextLink
                  title="How to measure"
                  onPress={() => {
                    Keyboard.dismiss();
                    setSheet('guide');
                  }}
                />
              </View>
              <TextLink title="Review and save now" onPress={openReview} />
            </View>
          ) : (
            <View style={{ gap: 12, marginTop: 12 }}>
              <Txt>Check each number and who measured you. Tap a row to change it.</Txt>
              <Txt muted>
                {count} of {keys.length} measurements added. Blank measurements stay blank. Your
                outfit request will tell you which ones it needs.
              </Txt>
              <Txt variant="supporting">
                Numbers shown in {unit === 'cm' ? 'centimetres (cm)' : 'inches (in)'}
              </Txt>
              {keys
                .filter((key) => showMissing || values[key] !== undefined)
                .map((key) => (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${measurements[key][0]}: ${values[key] === undefined ? 'Not added' : `${fromCm(values[key]!, unit)} ${unit}`}`}
                    accessibilityState={{ disabled: saving }}
                    disabled={saving}
                    onPress={() => openEntry(key, true)}
                    style={{
                      minHeight: 56,
                      paddingVertical: 10,
                      borderBottomWidth: 1,
                      borderColor: c.line,
                      gap: 4,
                    }}
                  >
                    <Txt variant="supporting">{measurements[key][0]}</Txt>
                    <Txt variant="supporting" style={{ color: c.accent }}>
                      {values[key] === undefined
                        ? 'Not added · Add'
                        : `${fromCm(values[key]!, unit)} ${unit} · Change`}
                    </Txt>
                  </Pressable>
                ))}
              {count < keys.length && (
                <TextLink
                  title={
                    showMissing
                      ? 'Hide blank measurements'
                      : `Show measurements not added (${keys.length - count})`
                  }
                  onPress={() => setShowMissing((previous) => !previous)}
                />
              )}
            </View>
          )}

          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: c.line,
              marginTop: 18,
              paddingTop: 14,
              gap: 4,
            }}
          >
            <Txt variant="supporting">Who measured you?</Txt>
            <Txt>{sources[source as keyof typeof sources] || source}</Txt>
            {!saving && (
              <TextLink
                title="Change who measured me"
                onPress={() => {
                  Keyboard.dismiss();
                  setSheet('source');
                }}
              />
            )}
          </View>
          <Txt variant="caption" muted style={{ marginVertical: 12 }}>
            These numbers come from a tape, not a photo. The body guide is an example, not a scan of
            you.
          </Txt>
          {data?.measurement && (
            <Txt variant="caption" muted style={{ marginBottom: 12 }}>
              Last confirmed {new Date(data.measurement.confirmed_at).toLocaleDateString()}. Check
              again before each request.
            </Txt>
          )}
          {savedElsewhere && (
            <Notice>
              Saved measurements have changed. Your entries here have not changed. Check them before
              saving.
            </Notice>
          )}
          {changed && (
            <Txt variant="caption" muted style={{ marginBottom: 12 }}>
              Changes are not saved yet. Save before leaving this screen.
            </Txt>
          )}
          {screen === 'review' && (
            <View style={{ gap: 12, marginTop: 10 }}>
              {Boolean(error) && <Notice error>{error}</Notice>}
              {saveError && (
                <Notice error>
                  We could not confirm the save. Your entries are still here. Check your connection,
                  then try saving again.
                </Notice>
              )}
              <Button
                title={
                  saving
                    ? 'Saving measurements…'
                    : saveError
                      ? 'Try saving again'
                      : 'Confirm and save measurements'
                }
                disabled={saving || demo}
                onPress={save}
              />
              {!saving && (
                <TextLink
                  title="Continue measuring"
                  onPress={() =>
                    openEntry(keys.find((key) => values[key] === undefined) || selected)
                  }
                />
              )}
            </View>
          )}
        </>
      )}
      {demo && <PreviewNote role="customer" />}
      <Sheet
        open={!!sheet}
        title={sheet === 'source' ? 'Who measured you?' : measurements[selected][0]}
        onClose={() => setSheet('')}
      >
        {sheet === 'source' && (
          <>
            {Object.entries(sources).map(([key, title], index) => (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={`Who measured you?: ${title}`}
                accessibilityState={{ checked: source === key }}
                aria-checked={source === key}
                onPress={() => {
                  setSource(key);
                  markChanged();
                }}
                style={{
                  borderWidth: 1,
                  borderColor: source === key ? c.accent : c.line,
                  borderRadius: 13,
                  padding: 13,
                  backgroundColor: c.surface,
                  minHeight: 64,
                }}
              >
                <Txt variant="supporting">
                  {title}
                  {source === key ? ' ✓' : ''}
                </Txt>
                <Txt variant="caption" muted>
                  {
                    [
                      'My tailor used a tape to measure me.',
                      'I used a tape to measure myself.',
                      'A friend or family member used a tape.',
                    ][index]
                  }
                </Txt>
              </Pressable>
            ))}
            <Button title="Done" onPress={() => setSheet('')} />
          </>
        )}
        {sheet === 'guide' && (
          <>
            <BodyGuide selected={selected} form={form} back={back} onView={setBack} />
            <Txt>{measurements[selected][1]}</Txt>
            <Txt muted>
              Keep the tape flat. Do not pull it tight. Ask a tailor or helper if you are unsure. Do
              not guess.
            </Txt>
            <Button icon="back" title="Back to my number" onPress={() => setSheet('')} />
          </>
        )}
      </Sheet>
    </Page>
  );
}
