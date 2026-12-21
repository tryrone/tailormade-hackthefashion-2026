import { ScreenHeading, TaskSection } from './DesignSystem';
import syntheticAvatar from './dev/automatic-image-fixture.json';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Switch, View, AppState } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Crypto from 'expo-crypto';
import {
  createAvatarBodySnapshot,
  approximateModelBinding,
  approximateModelDisclosure,
  approximateModelShapesFor,
  approximateModelShapeLabel,
  avatarBodyBinding,
  measurements,
  type MeasurementKey,
  automaticImageConsent,
  currentImageValue,
  automaticImageDisclosure,
  imageBase64,
  type ImageJobStatus,
} from '@tailormade/core';
import { client, configured } from './client';
import { useApp } from './state';
import { useIllustrativeModelPreference } from './useIllustrativeModelPreference';
import { ApproximateModelCapture } from './ApproximateModelCapture';
import { AutomaticAvatarCapture } from './AutomaticAvatarCapture';
import { AutomaticImageReview } from './AutomaticImageReview';
import { preparePhoto, sha256 } from './visualTryOn/preparePhoto';
import type { PreparedPhoto } from './visualTryOn/photo';
import { sceneScript } from './body3d/bundle';
import { Button, Notice, Txt, Disclosure, light as c } from './ui';
import { automaticImageIdentity } from './automaticImageIdentity';
type Result = {
  id: string;
  status: ImageJobStatus;
  url?: string | null;
  code?: string | null;
  reference_hash: string;
  avatar_hash: string;
  kind: 'generated-image-2d';
  provider_profile?: 'baseline' | 'max-quality';
  credit_cap?: 1 | 3;
};
const pending = (s: string) =>
  ['uploading', 'queued', 'submitting', 'waiting', 'polling'].includes(s);
export function AutomaticImagePreview({
  synthetic = false,
  mode = 'saved-measurements',
  initialReference = null,
  modelAction,
}: {
  synthetic?: boolean;
  mode?: 'saved-measurements' | 'approximate-model';
  initialReference?: (PreparedPhoto & { localIdentity: string }) | null;
  modelAction?: React.ReactNode;
}) {
  const { data, session, demo } = useApp();
  const approximate = mode === 'approximate-model';
  const modelPreference = useIllustrativeModelPreference();
  const { form: modelForm, shape: modelShape } = modelPreference.selection;
  const [approximationAccepted, setApproximationAccepted] = useState(false);
  const canUseService = configured && !!session && !demo && (!approximate || modelPreference.ready);
  const [selectedPhoto, setPhoto] = useState<(PreparedPhoto & { localIdentity: string }) | null>(
      null,
    ),
    [capture, setCapture] = useState<{ png: string; localIdentity: string } | null>(null),
    [hashedAvatar, setHashedAvatar] = useState<{ png: string; hash: string } | null>(null),
    [reviewRevision, setReviewRevision] = useState(0),
    [rendererHash, setRendererHash] = useState(''),
    [consent, setConsent] = useState(false),
    [settings, setSettings] = useState<{
      enabled: boolean;
      consent_version: string;
      processor: string;
      provider_profile?: 'baseline' | 'max-quality';
      credit_cap?: 1 | 3;
      dispatch_enabled?: boolean;
    } | null>(null),
    [savedJob, setJob] = useState<(Result & { localIdentity: string }) | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const epoch = useRef(0),
    request = useRef<{ id: string; payload: Record<string, unknown> } | null>(null);
  const referenceIdentity = automaticImageIdentity(data, session?.user.id, demo, synthetic);
  const identity = approximate
    ? JSON.stringify({
        context: referenceIdentity,
        mode,
        form: modelForm,
        shape: modelShape,
        preferenceReady: modelPreference.ready,
      })
    : referenceIdentity;
  const photo = currentImageValue(selectedPhoto, referenceIdentity),
    job = currentImageValue(savedJob, identity),
    avatar = currentImageValue(capture, identity)?.png ?? '';
  // Hash the exact captured PNG bytes locally, not the base64 text or a newly rendered body.
  useEffect(() => {
    let active = true;
    setHashedAvatar(null);
    if (avatar)
      void (async () => {
        const bytes = Uint8Array.from(atob(avatar.replace(/^data:image\/png;base64,/, '')), (c) =>
          c.charCodeAt(0),
        );
        const hash = await sha256(bytes);
        if (active) setHashedAvatar({ png: avatar, hash });
      })().catch(() => {
        // A missing local hash leaves review incomplete; it must not block basic result display.
        if (active) setHashedAvatar(null);
      });
    return () => {
      active = false;
    };
  }, [avatar, identity]);
  const bodyResult = useMemo(() => {
    if (approximate) return null;
    if (synthetic)
      return createAvatarBodySnapshot(syntheticAvatar.measurements, syntheticAvatar.form);
    const form =
      data?.measurement?.body_form ??
      data?.profile.body_form ??
      (data?.profile.gender === 'female'
        ? 'feminine'
        : data?.profile.gender === 'male'
          ? 'masculine'
          : null);
    return createAvatarBodySnapshot(data?.measurement?.values_cm ?? {}, form);
  }, [identity]);
  const snapshot = bodyResult?.status === 'ready' ? bodyResult.snapshot : null;
  const measurementNames = (keys: string[]) =>
    keys
      .map((key) =>
        key === 'body_form' ? 'Body form' : (measurements[key as MeasurementKey]?.[0] ?? key),
      )
      .join(', ');
  async function api(payload: Record<string, unknown>) {
    if (!canUseService) throw new Error('Automatic generation is unavailable in sample preview.');
    const { data, error } = await client.functions.invoke('automatic-image', { body: payload });
    if (error || data?.error) {
      const context = error?.context;
      const detail =
        data ?? (context instanceof Response ? await context.json().catch(() => null) : null);
      throw Object.assign(
        new Error(
          detail?.error ?? 'Preview service unavailable. Refresh status before resubmitting.',
        ),
        { unreserved: detail?.code === 'not_reserved' },
      );
    }
    return data;
  }
  useEffect(() => {
    const n = ++epoch.current;
    setPhoto(
      (previous) =>
        currentImageValue(previous, referenceIdentity) ??
        currentImageValue(initialReference, referenceIdentity),
    );
    setCapture(null);
    setRendererHash('');
    setConsent(false);
    setApproximationAccepted(false);
    setJob(null);
    setSettings(null);
    request.current = null;
    setBusy(false);
    setError('');
    if (canUseService)
      void api({ action: 'settings' })
        .then((s) => {
          if (epoch.current === n) setSettings(s);
        })
        .catch(() => {
          if (epoch.current === n)
            setError('Automatic generation is not activated or its service is unavailable.');
        });
    void Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, sceneScript).then((h) => {
      if (epoch.current === n) setRendererHash(h);
    });
    return () => {
      epoch.current++;
    };
  }, [identity]);
  async function refreshAvailability() {
    const n = epoch.current;
    try {
      const next = await api({ action: 'settings' });
      if (n !== epoch.current) return;
      if (settings?.consent_version !== next.consent_version) setConsent(false);
      setSettings(next);
      setError('');
    } catch {
      if (n !== epoch.current) return;
      setSettings(null);
      setConsent(false);
      setError('Generation availability could not be refreshed. Your selected photo stays local.');
    }
  }
  async function refresh(id = job?.id ?? request.current?.id) {
    if (!id) return;
    setReviewRevision((value) => value + 1);
    const n = epoch.current;
    try {
      const next = await api({ action: 'status', id });
      if (n === epoch.current) {
        setJob({ ...next, localIdentity: identity });
        setError('');
      }
    } catch {
      if (n === epoch.current)
        setError(
          'Status unavailable. The same request may still finish; no new generation was submitted.',
        );
    }
  }
  useEffect(() => {
    if (!job || !pending(job.status)) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh(job.id);
    }, 10000);
    return () => clearInterval(timer);
  }, [job?.id, job?.status, identity]);
  async function choose() {
    const n = epoch.current;
    setBusy(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        exif: false,
      });
      if (!result.canceled) {
        const next = await preparePhoto(result.assets[0]);
        if (n === epoch.current) {
          epoch.current++; // Invalidate pending status responses for the replaced reference.
          setPhoto({ ...next, localIdentity: referenceIdentity });
          setBusy(false);
          setConsent(false);
          setJob(null);
          request.current = null;
        }
      }
    } catch {
      if (n === epoch.current) setError('Photo could not be prepared locally.');
    } finally {
      if (n === epoch.current) setBusy(false);
    }
  }
  async function generate() {
    if (
      !canUseService ||
      !photo ||
      !avatar ||
      (!approximate && !snapshot) ||
      (approximate && (!modelPreference.ready || !approximationAccepted)) ||
      !consent ||
      !rendererHash ||
      !settings?.enabled ||
      settings.consent_version !== automaticImageConsent
    )
      return;
    const n = epoch.current;
    setBusy(true);
    setError('');
    const payload = {
      action: 'create',
      id: Crypto.randomUUID(),
      reference: imageBase64(photo.normalized),
      avatar: avatar.replace(/^data:image\/png;base64,/, ''),
      binding: approximate
        ? approximateModelBinding(modelForm, rendererHash, modelShape)
        : avatarBodyBinding(snapshot!, rendererHash),
      consent: true,
      consent_version: automaticImageConsent,
    };
    // Retain exact request ID/payload across ambiguous network outcomes; never create a paid retry automatically.
    if (!request.current) request.current = { id: payload.id, payload };
    try {
      const next = await api(request.current.payload);
      if (n === epoch.current) setJob({ ...next, localIdentity: identity });
    } catch (e) {
      if (n === epoch.current) {
        if ((e as { unreserved?: boolean }).unreserved) request.current = null;
        setError(e instanceof Error ? e.message : 'Submission unconfirmed. Refresh this request.');
      }
    } finally {
      if (n === epoch.current) setBusy(false);
    }
  }
  const locked =
    (!!request.current && !job) || !!(job && (pending(job.status) || job.status === 'uncertain'));
  return (
    <>
      <ScreenHeading
        title="Visual outfit preview"
        subtitle="See your garment on a model. Style illustration · fit may vary."
      />
      {synthetic && (
        <Notice>Local synthetic acceptance check. External generation is disabled.</Notice>
      )}
      <TaskSection title="Garment photo">
        {photo && (
          <Image
            accessible
            accessibilityLabel="Selected garment reference"
            source={{ uri: photo.data }}
            style={{
              height: 192,
              width: '100%',
              resizeMode: 'contain',
              borderRadius: 14,
              backgroundColor: c.soft,
            }}
          />
        )}
        <Txt variant="supporting" muted>
          Use one clear front view with the whole garment visible, including the neckline, sleeves
          and hem.
        </Txt>
        <Button
          secondary={!!photo}
          icon="image"
          title={photo ? 'Replace garment photo' : 'Choose garment photo'}
          disabled={busy || locked || (approximate && !modelPreference.ready)}
          onPress={() => void choose()}
        />
      </TaskSection>
      <TaskSection title={approximate ? 'Standard model' : 'Your saved model'}>
        {approximate ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              {!!avatar && (
                <Image
                  accessible
                  accessibilityLabel="Frozen standard illustration model, not your measured body"
                  source={{ uri: avatar }}
                  style={{
                    width: 104,
                    height: 144,
                    resizeMode: 'contain',
                    borderRadius: 14,
                    backgroundColor: '#F0EFEB',
                  }}
                />
              )}
              <View style={{ flex: 1, gap: 5 }}>
                <Txt variant="label" style={{ textTransform: 'capitalize' }}>
                  {modelForm}
                </Txt>
                <Txt variant="section">{approximateModelShapeLabel(modelShape)}</Txt>
                <Txt variant="supporting" muted>
                  Uses a standard body shape.
                </Txt>
              </View>
            </View>
            {!modelPreference.ready ? (
              <Txt muted variant="supporting">
                Loading your illustrative model choice…
              </Txt>
            ) : !avatar ? (
              <ApproximateModelCapture
                key={identity}
                form={modelForm}
                shape={modelShape}
                onCapture={(png) => setCapture({ png, localIdentity: identity })}
              />
            ) : null}
            <Disclosure title="Change model">
              <View style={{ gap: 8 }}>
                {(['feminine', 'masculine'] as const).map((form) => (
                  <Button
                    key={form}
                    secondary={modelForm !== form}
                    title={
                      modelForm === form
                        ? `${form === 'feminine' ? 'Feminine' : 'Masculine'} model selected`
                        : `Use ${form} standard model`
                    }
                    disabled={busy || locked || !modelPreference.ready}
                    onPress={() => {
                      if (modelForm !== form)
                        void modelPreference.setSelection({ form, shape: 'standard' });
                    }}
                  />
                ))}
                <Txt variant="label">Illustrative shape</Txt>
                {approximateModelShapesFor(modelForm).map((shape) => {
                  const label = approximateModelShapeLabel(shape);
                  return (
                    <Button
                      key={shape}
                      secondary={modelShape !== shape}
                      title={
                        modelShape === shape
                          ? `${label} selected`
                          : `Use ${label.toLowerCase()} illustration`
                      }
                      disabled={busy || locked || !modelPreference.ready}
                      onPress={() => void modelPreference.setSelection({ form: modelForm, shape })}
                    />
                  );
                })}
                <Txt variant="supporting" muted>
                  {approximateModelDisclosure}
                </Txt>
              </View>
            </Disclosure>
            {modelPreference.storageError && (
              <Notice>Your model choice will only be kept for this session.</Notice>
            )}
          </>
        ) : !snapshot ? (
          <Notice>
            {bodyResult?.status === 'missing'
              ? 'Save your body form and the missing core body measurements before capturing an avatar.'
              : 'Some saved measurements are invalid or outside the current avatar range. No body capture was created.'}
            {' Check: '}
            {bodyResult && bodyResult.status !== 'ready'
              ? measurementNames(bodyResult.issues.map((issue) => issue.field))
              : ''}
            .
          </Notice>
        ) : avatar ? (
          <Image
            accessible
            accessibilityLabel="Frozen front view of your existing avatar for this request"
            source={{ uri: avatar }}
            style={{
              width: '100%',
              height: 216,
              resizeMode: 'contain',
              borderRadius: 14,
              backgroundColor: '#F0EFEB',
            }}
          />
        ) : (
          <AutomaticAvatarCapture
            key={identity}
            snapshot={snapshot}
            onCapture={(png) => setCapture({ png, localIdentity: identity })}
          />
        )}
        {modelAction}
      </TaskSection>
      {snapshot?.missing.length ? (
        <Notice>
          Missing measurements: {measurementNames(snapshot.missing)}. Unmeasured body details remain
          generic.
        </Notice>
      ) : null}
      {snapshot?.unmapped.length ? (
        <Notice>
          Saved but not mapped to body shape yet: {measurementNames(snapshot.unmapped)}. These
          values are preserved, but this avatar does not represent them.
        </Notice>
      ) : null}
      <TaskSection title="Generate preview">
        {settings?.provider_profile && settings.credit_cap ? (
          <Txt>
            {settings.provider_profile === 'max-quality' ? 'Try-On Max' : 'Standard preview'} ·{' '}
            {settings.credit_cap} provider {settings.credit_cap === 1 ? 'credit' : 'credits'} per
            image. No automatic paid retry.
          </Txt>
        ) : null}
        {settings?.enabled && settings.dispatch_enabled === false ? (
          <Notice>
            Test uploads are enabled. Provider processing is paused until this request is reviewed.
          </Notice>
        ) : null}
        {approximate ? (
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Switch
              accessibilityLabel="Acknowledge standard-model visual preview"
              value={approximationAccepted}
              disabled={locked}
              onValueChange={setApproximationAccepted}
            />
            <Txt style={{ flex: 1 }}>
              I understand this model is not my measured body and the preview cannot show fit.
            </Txt>
          </View>
        ) : null}
        <Txt variant="supporting" muted>
          {approximate
            ? 'FASHN receives your garment photo and selected standard model image. We send no saved measurements. AI may change garment details or body shape.'
            : automaticImageDisclosure}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Switch
            accessibilityLabel="Consent to external image generation"
            value={consent}
            disabled={locked}
            onValueChange={setConsent}
          />
          <Txt style={{ flex: 1 }}>I agree to this external processing.</Txt>
        </View>
        {canUseService && !request.current && !job ? (
          <Button
            secondary
            title="Refresh generation availability"
            disabled={busy}
            onPress={() => void refreshAvailability()}
          />
        ) : null}
        {!settings?.enabled ? (
          <Notice>
            Automatic generation is not activated for this account. Selecting a photo stays local.
            Your selected reference and avatar are not sent until generation is enabled and you
            consent.
          </Notice>
        ) : null}
        <Button
          title={busy ? 'Preparing…' : 'Generate outfit image'}
          disabled={
            busy ||
            !!request.current ||
            locked ||
            !photo ||
            !avatar ||
            !consent ||
            (approximate && (!modelPreference.ready || !approximationAccepted)) ||
            !settings?.enabled ||
            !rendererHash
          }
          onPress={() => void generate()}
        />
      </TaskSection>
      {canUseService && (approximate || snapshot) && rendererHash && !busy ? (
        <Button
          secondary
          title={
            approximate
              ? 'Recover latest request for this standard model'
              : 'Recover latest request for this avatar'
          }
          onPress={() => {
            const n = epoch.current;
            setReviewRevision((value) => value + 1);
            setBusy(true);
            void (async () => {
              const binding = approximate
                ? approximateModelBinding(modelForm, rendererHash, modelShape)
                : avatarBodyBinding(snapshot!, rendererHash);
              const hash = await Crypto.digestStringAsync(
                Crypto.CryptoDigestAlgorithm.SHA256,
                JSON.stringify(binding),
              );
              const history = await api({ action: 'history', binding_hash: hash });
              if (n !== epoch.current) return;
              const previous = history.jobs?.[0];
              if (previous) {
                if (request.current?.id !== previous.id) {
                  setPhoto(null);
                  setConsent(false);
                  request.current = null;
                }
                setJob({ ...previous, localIdentity: identity });
                await refresh(previous.id);
              } else setError('No saved image request matches this exact avatar and renderer.');
            })()
              .catch(() => {
                if (n === epoch.current) setError('Request recovery unavailable.');
              })
              .finally(() => {
                if (n === epoch.current) setBusy(false);
              });
          }}
        />
      ) : null}
      {request.current || job ? (
        <Button secondary title="Refresh this request" onPress={() => void refresh()} />
      ) : null}
      {request.current && (!job || job.status === 'uploading') ? (
        <Button
          secondary
          title="Resume this same upload"
          disabled={busy}
          onPress={() => void generate()}
        />
      ) : null}
      {job ? (
        <>
          <Txt>
            {approximate ? 'Illustrative-model visual preview' : 'Image preview'}:{' '}
            {job.status.replaceAll('_', ' ')}
          </Txt>
          {approximate ? (
            <Disclosure title="About the standard picture guide">
              <Txt variant="supporting">{approximateModelDisclosure}</Txt>
            </Disclosure>
          ) : null}
          {job.provider_profile && job.credit_cap ? (
            <Txt>
              This request:{' '}
              {job.provider_profile === 'max-quality' ? 'Try-On Max' : 'Standard preview'} ·{' '}
              {job.credit_cap} provider {job.credit_cap === 1 ? 'credit' : 'credits'}.
            </Txt>
          ) : null}
          <Txt>
            Request {job.id} · reference {job.reference_hash?.slice(0, 12) ?? 'unchanged'}
          </Txt>
          {job.status === 'ready' ? (
            <Notice>
              Compare this image with your reference before relying on it: check the hem length,
              neckline, sleeves, silhouette, colour and pattern. AI can change these details and
              body proportions. This image is an illustration, not a verified design or fit.
            </Notice>
          ) : null}
          {job.status === 'ready' && job.url ? (
            <AutomaticImageReview
              context={{
                jobId: job.id,
                status: job.status,
                resultUrl: job.url,
                referenceHash: job.reference_hash,
                avatarHash: job.avatar_hash,
                localReferenceHash: photo?.metadata.normalizedHash,
                localAvatarHash: hashedAvatar?.png === avatar ? hashedAvatar?.hash : null,
                bodyIdentity: identity,
                revision: reviewRevision,
              }}
              reference={photo?.data ?? null}
              avatar={avatar || null}
              blocked={busy || !!error}
              onImageError={() => setError('Private image link expired. Refresh this request.')}
            />
          ) : null}
          {job.status === 'uncertain' ? (
            <Notice>
              Submission or completion is uncertain. No automatic paid retry will occur. Contact
              support with this request ID.
            </Notice>
          ) : null}
          {job.status === 'failed' ? (
            <Notice>
              The provider could not produce a usable image. No substitute outfit is shown.
            </Notice>
          ) : null}
        </>
      ) : null}
      {locked ? (
        <Button
          secondary
          title="Cancel preview"
          onPress={() => {
            const n = epoch.current;
            const id = job?.id ?? request.current?.id;
            void api({ action: 'cancel', id })
              .then((v) => {
                if (n === epoch.current) {
                  setJob({ ...v, localIdentity: identity });
                  request.current = null;
                }
              })
              .catch(() => {
                if (n === epoch.current)
                  setError('Cancellation unconfirmed. Refresh this request.');
              });
          }}
        />
      ) : null}
      {error ? <Notice error>{error}</Notice> : null}
    </>
  );
}
