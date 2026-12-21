import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, Switch, View } from 'react-native';
import * as Picker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { brandColors as c, createAvatarBodySnapshot } from '@tailormade/core';
import { AutomaticAvatarCapture } from './AutomaticAvatarCapture';
import { ApproximateModelCapture } from './ApproximateModelCapture';
import { client, configured } from './client';
import { ReferenceImage } from './OutfitUI';
import { Sheet } from './Sheet';
import { useApp } from './state';
import { Notice, Txt } from './ui';
import { selectedClothsyForm, selectedClothsyMessages } from './selectedClothsyModel';

type GarmentKind = 'top' | 'bottom' | 'dress';
type Picked = { uri: string; width: number; height: number };
const garmentKinds: ReadonlyArray<[GarmentKind, string]> = [
  ['top', 'Top'],
  ['bottom', 'Bottom'],
  ['dress', 'Dress / jumpsuit'],
];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const maxDataLength = 2_000_000;

async function selectedGarmentData(image: Picked) {
  const context = ImageManipulator.manipulate(image.uri);
  try {
    if (Math.max(image.width, image.height) > 1120)
      context.resize(image.width >= image.height ? { width: 1120 } : { height: 1120 });
    const result = await context.renderAsync();
    try {
      const image = await result.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.78,
        base64: true,
      });
      if (!image.base64 || image.base64.length > maxDataLength) throw new Error('image_limit');
      return 'data:image/jpeg;base64,' + image.base64;
    } finally {
      result.release();
    }
  } finally {
    context.release();
  }
}
type ProviderResult = { status?: string; code?: string; attemptId?: string; imageUrl?: string };

export function SelectedClothsyPanel({
  image,
  busy,
  onQuote,
  initialKind = 'top',
  browserStandardPortrait,
}: {
  image: Picked;
  busy: boolean;
  onQuote: () => void;
  initialKind?: GarmentKind;
  browserStandardPortrait?: string;
}) {
  const { data, session, demo } = useApp();
  const [open, setOpen] = useState(false);
  const [alternate, setAlternate] = useState<Picked | null>(null);
  const [kind, setKind] = useState<GarmentKind>(initialKind);
  const [agreed, setAgreed] = useState(false);
  const [useStock, setUseStock] = useState(Boolean(browserStandardPortrait));
  const [avatar, setAvatar] = useState<{ identity: string; uri: string } | null>(null);
  const [result, setResult] = useState('');
  const [attemptId, setAttemptId] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [captureVersion, setCaptureVersion] = useState(0);
  const form = selectedClothsyForm(
    data?.measurement?.body_form,
    data?.profile.body_form,
    data?.profile.gender,
  );
  const model = useMemo(() => {
    const stored = data?.measurement?.body_form;
    const compatible = !stored || stored === form;
    return createAvatarBodySnapshot(compatible ? (data?.measurement?.values_cm ?? {}) : {}, form);
  }, [data?.measurement, form]);
  const useMeasured = model.status === 'ready' && !useStock;
  const chosen = alternate ?? image;
  const inputModel = JSON.stringify([
    session?.user.id,
    form,
    useMeasured ? model : 'stock',
    captureVersion,
  ]);
  const currentAvatar =
    (useStock && Platform.OS === 'web' && form === 'masculine' && browserStandardPortrait) ||
    (avatar?.identity === inputModel ? avatar.uri : '');

  const identity = JSON.stringify([inputModel, chosen.uri, kind]);
  const current = useRef(identity);
  current.current = identity;
  const alive = useRef(true);
  const lock = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    setAgreed(false);
    setResult('');
    setAttemptId('');
    setWaiting(false);
    setError('');
    setLoading(false);
  }, [identity]);
  const isCurrent = (key: string) => alive.current && current.current === key;
  const previewModel = form === 'masculine' ? 'Male' : 'Female';
  const quote = () => {
    setOpen(false);
    onQuote();
  };

  async function crop() {
    try {
      const p = await Picker.requestMediaLibraryPermissionsAsync();
      if (!p.granted) {
        setError('Allow photo access to select a garment crop.');
        return;
      }
      const choice = await Picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: Platform.OS !== 'web',
        quality: 0.95,
      });
      if (!choice.canceled) setAlternate(choice.assets[0]);
    } catch {
      setError('Could not open your photo library.');
    }
  }
  async function call(body: object): Promise<ProviderResult> {
    const { data, error } = await client.functions.invoke('clothsy-selected', { body });
    if (!error) return data ?? {};
    const detail =
      error.context instanceof Response ? await error.context.json().catch(() => null) : null;
    return detail?.code ? detail : { status: 'error', code: 'connection' };
  }
  async function generate() {
    if (lock.current || !agreed || !currentAvatar || !form || busy) return;
    if (!configured || !session || demo) {
      setError(selectedClothsyMessages.sign_in);
      return;
    }
    const bound = identity;
    lock.current = true;
    setError('');
    setWaiting(false);
    setLoading(true);
    try {
      const initial = attemptId
        ? { action: 'status', attemptId }
        : {
            action: 'start',
            consent: 'clothsy-selected-v1',
            person: currentAvatar,
            garment: await selectedGarmentData(chosen),
            garmentKind: kind,
          };
      if (!isCurrent(bound)) return;
      let response = await call(initial);
      for (let i = 0; i < 20; i++) {
        if (!isCurrent(bound)) return;
        if (response.attemptId) setAttemptId(response.attemptId);
        if (response.status === 'ready' && response.imageUrl) {
          setResult(response.imageUrl);
          return;
        }
        if (response.status !== 'pending' || !response.attemptId) {
          if (response.code === 'expired') setAttemptId('');
          setError(
            selectedClothsyMessages[response.code ?? ''] ??
              'Could not reach Clothsy. Check your connection and try again.',
          );
          return;
        }
        if (i === 19) {
          setWaiting(true);
          return;
        }
        await sleep(2600);
        if (!isCurrent(bound)) return;
        response = await call({ action: 'status', attemptId: response.attemptId });
      }
    } catch (e) {
      if (isCurrent(bound))
        setError(
          e instanceof Error && e.message === 'image_limit'
            ? selectedClothsyMessages.image_limit
            : 'Could not prepare the photos. Try a clearer garment image.',
        );
    } finally {
      lock.current = false;
      if (isCurrent(bound)) setLoading(false);
    }
  }

  return (
    <View
      style={{
        padding: 18,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.soft,
        gap: 10,
      }}
    >
      <Txt variant="supporting" style={{ fontWeight: '700' }}>
        Try it on my model
      </Txt>
      <Txt muted variant="supporting">
        Preview one garment from your reference. This won’t send a quote.
      </Txt>
      <Action title="Try on this garment" disabled={busy} onPress={() => setOpen(true)} />
      <Sheet open={open} title="Try on this garment" onClose={() => setOpen(false)}>
        <View style={{ gap: 14 }}>
          {result ? (
            <>
              <ReferenceImage
                uri={result}
                label="Your Clothsy try-on"
                viewerTitle="Try-on result"
                width="100%"
                height={400}
              />
              <Txt muted variant="supporting">
                AI style preview using the chosen garment and your selected model. Not a fit or size
                guarantee.
              </Txt>
              <Action
                title="Try another garment"
                secondary
                onPress={() => {
                  setResult('');
                  void crop();
                }}
              />
            </>
          ) : (
            <>
              <Txt variant="supporting" style={{ fontWeight: '700' }}>
                1. Choose one garment
              </Txt>
              <ReferenceImage
                uri={chosen.uri}
                label={alternate ? 'Selected garment crop' : 'Your reference image'}
                width={195}
                height={185}
              />
              <Txt muted variant="supporting">
                If your photo shows more than one item, select it again and crop to the piece you
                want. Keep any faces out of the crop.
              </Txt>
              <Action
                title={Platform.OS === 'web' ? 'Choose a garment image' : 'Select and crop garment'}
                secondary
                disabled={loading}
                onPress={() => void crop()}
              />
              {alternate && (
                <Action
                  title="Use original reference instead"
                  secondary
                  disabled={loading}
                  onPress={() => setAlternate(null)}
                />
              )}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {garmentKinds.map(([key, label]) => (
                  <Action
                    key={key}
                    title={label}
                    selected={kind === key}
                    disabled={loading}
                    onPress={() => setKind(key)}
                  />
                ))}
              </View>
              <Txt variant="supporting" style={{ fontWeight: '700' }}>
                2. Check the model
              </Txt>
              {!form ? (
                <Notice>
                  Choose a body form in My Fit first. TailorMade won’t pick a model for you.
                </Notice>
              ) : (
                <>
                  <Txt>
                    {previewModel} {useMeasured ? 'My Fit model' : 'standard model'}
                  </Txt>
                  {!useMeasured && !useStock ? (
                    <Notice>
                      Your measured model isn’t available. Choose a standard model of the same form
                      to continue.
                    </Notice>
                  ) : currentAvatar ? (
                    <Image
                      source={{ uri: currentAvatar }}
                      accessibilityLabel={previewModel + ' model image to send to Clothsy'}
                      resizeMode="contain"
                      style={{
                        height: 170,
                        width: '100%',
                        backgroundColor: '#F0EFEB',
                        borderRadius: 14,
                      }}
                    />
                  ) : (
                    open &&
                    (useMeasured && model.status === 'ready' ? (
                      <AutomaticAvatarCapture
                        providerCapture
                        key={inputModel}
                        snapshot={model.snapshot}
                        height={170}
                        onCapture={(uri) => setAvatar({ identity: inputModel, uri })}
                      />
                    ) : (
                      <ApproximateModelCapture
                        providerCapture
                        key={inputModel}
                        form={form}
                        height={170}
                        onCapture={(uri) => setAvatar({ identity: inputModel, uri })}
                      />
                    ))
                  )}
                  {!useStock && (
                    <Action
                      title={'Use standard ' + previewModel.toLowerCase() + ' model instead'}
                      secondary
                      disabled={loading}
                      onPress={() => setUseStock(true)}
                    />
                  )}
                  {useStock && !browserStandardPortrait && model.status === 'ready' && (
                    <Action
                      title="Use my measured model instead"
                      secondary
                      disabled={loading}
                      onPress={() => setUseStock(false)}
                    />
                  )}
                  {!currentAvatar && (useMeasured || useStock) && (
                    <Action
                      title="Reload model preview"
                      secondary
                      disabled={loading}
                      onPress={() => setCaptureVersion((n) => n + 1)}
                    />
                  )}
                </>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Switch
                  accessibilityLabel="Confirm image rights and allow sending to Clothsy"
                  value={agreed}
                  disabled={loading}
                  onValueChange={setAgreed}
                />
                <Txt variant="supporting" style={{ flex: 1 }}>
                  I have permission to use this garment image and agree to send it and the model
                  image to Clothsy. My measurements and original quote draft aren’t sent.
                </Txt>
              </View>
              {!!error && <Notice error>{error}</Notice>}
              {waiting && <Notice>Clothsy is still working. Check the same preview again.</Notice>}
              {loading ? (
                <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator />
                  <Txt>Clothsy is preparing your try-on…</Txt>
                </View>
              ) : (
                <Action
                  title={attemptId ? 'Check preview' : 'Send to Clothsy and try on'}
                  disabled={!agreed || !currentAvatar || !form || busy}
                  onPress={() => void generate()}
                />
              )}
            </>
          )}
          <Action
            title={result ? 'Continue to tailor quote' : 'Continue without preview'}
            secondary
            disabled={busy}
            onPress={quote}
          />
        </View>
      </Sheet>
    </View>
  );
}
function Action({
  title,
  onPress,
  disabled = false,
  secondary = false,
  selected,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  selected?: boolean;
}) {
  const filled = selected ?? !secondary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 46,
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 10,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: filled ? '#6D3BCB' : c.line,
        backgroundColor: filled ? '#6D3BCB' : c.surface,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Txt
        variant="supporting"
        style={{ fontWeight: '700', textAlign: 'center', color: filled ? '#FFFFFF' : '#201731' }}
      >
        {title}
      </Txt>
    </Pressable>
  );
}
