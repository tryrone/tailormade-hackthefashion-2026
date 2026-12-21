import { ReadyImage } from './ReadyImage';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import * as Crypto from 'expo-crypto';
import {
  automaticImageConsent,
  automaticImageDisclosure,
  approximateModelDisclosure,
  approximateModelShapeLabel,
  approximateModelShapesFor,
  type AvatarBodySnapshot,
} from '@tailormade/core';
import {
  matchingRequestImage,
  requestImageScope,
  requestImageStatus,
  type RequestImageContext,
  type RequestImageModel,
} from '../../../packages/core/src/requestImage';
import { client, configured } from './client';
import { useApp } from './state';
import { useIllustrativeModelPreference } from './useIllustrativeModelPreference';
import { ApproximateModelCapture } from './ApproximateModelCapture';
import { AutomaticAvatarCapture } from './AutomaticAvatarCapture';
import { sceneScript } from './body3d/bundle';
import { Button, Choices, Disclosure, Notice, Txt } from './ui';
import { ScreenHeading, TaskSection } from './DesignSystem';
import { submissionLoading } from './submissionLoading';
import { OutfitHeader } from './OutfitUI';
import { TextLink } from './ProfileUI';
import { loadedPhotoRatio, PhotoViewer } from './PhotoViewer';

type Settings = {
  enabled: boolean;
  consent_version: string;
  credit_cap: number;
  dispatch_enabled: boolean;
};
const pending = (status?: string) =>
  ['uploading', 'queued', 'submitting', 'waiting', 'polling'].includes(status ?? '');

/** Mounted by owner/order key. No body, photo or signed URL is saved to local storage. */
export function RequestPicturePreview({ orderId }: { orderId: string }) {
  const { session, data, demo, refresh: refreshWorkspace } = useApp();
  const preference = useIllustrativeModelPreference();
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const owner = session?.user.id;
  const scope = requestImageScope(owner, orderId, demo);
  const liveScope = useRef(scope);
  liveScope.current = scope;
  const alive = useRef(true),
    lock = useRef(false),
    reading = useRef(false),
    initialModel = useRef(false),
    readAgain = useRef(false),
    workspaceReading = useRef(false),
    renewedLinks = useRef(new Set<string>()),
    failedLinks = useRef(new Set<string>()),
    readSequence = useRef(0);
  const [saved, setSaved] = useState<RequestImageContext | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(''),
    [consent, setConsent] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [mode, setMode] = useState<'stock' | 'measured'>('stock');
  const [renderer, setRenderer] = useState('');
  const [compare, setCompare] = useState(false);
  const [viewing, setViewing] = useState<'result' | 'reference' | null>(null);
  const [resultRatio, setResultRatio] = useState(1);
  const [loadedResult, setLoadedResult] = useState<string | null>(null);
  const [imageLoadError, setImageLoadError] = useState(false);
  const imageErrorRef = useRef(imageLoadError);
  imageErrorRef.current = imageLoadError;
  const [captured, setCaptured] = useState<{ identity: string; png: string } | null>(null);
  const context = matchingRequestImage(saved, owner, orderId);
  const attempt = context?.attempt;
  const model: RequestImageModel =
    attempt?.model ??
    (mode === 'stock'
      ? { mode: 'stock', ...preference.selection }
      : { mode: 'measured', measurement_version_id: context?.measurement_version_id ?? '' });
  const modelIdentity = JSON.stringify([scope, model, renderer, context?.measurement_version_id]);
  const avatar = captured?.identity === modelIdentity ? captured.png : '';
  const frozenRenderer = attempt?.binding.renderer_hash;
  const canCapture = !attempt || (attempt.status === 'uploading' && frozenRenderer === renderer);
  const canUse = configured && !!owner && !demo;
  const isCurrent = () => alive.current && liveScope.current === scope;
  async function api(action: string, extra: Record<string, unknown> = {}) {
    if (!canUse || !isCurrent()) throw new Error('Sign in to open your saved request.');
    const result = await client.functions.invoke('automatic-image', { body: { action, ...extra } });
    if (result.error || result.data?.error) {
      const response = result.error?.context;
      const detail =
        result.data ??
        (response instanceof Response ? await response.json().catch(() => null) : null);
      throw new Error(
        detail?.error ?? 'Picture status could not be checked. Your price request is unchanged.',
      );
    }
    return result.data;
  }
  async function reconcile(showLoading = false) {
    if (!isCurrent() || !focusedRef.current || lock.current) return;
    if (reading.current) {
      readAgain.current = true;
      return;
    }
    reading.current = true;
    const sequence = ++readSequence.current;
    if (showLoading) setLoading(true);
    try {
      const [next, config] = await Promise.all([
        api('request_context', { order_id: orderId }),
        api('settings').catch(() => null),
      ]);
      if (!isCurrent() || readSequence.current !== sequence) return;
      if (!matchingRequestImage(next, owner, orderId))
        throw new Error('This picture belongs to a different request.');
      if (!initialModel.current) {
        initialModel.current = true;
        if (!next.attempt && next.snapshot) setMode('measured');
      }
      setSaved(next);
      setSettings((previous) => {
        if (previous?.consent_version !== config?.consent_version) setConsent(false);
        return config;
      });
      setUncertain(false);
      setError('');
    } catch (e) {
      if (isCurrent() && readSequence.current === sequence)
        setError(e instanceof Error ? e.message : 'Picture status unavailable.');
    } finally {
      if (isCurrent() && readSequence.current === sequence) setLoading(false);
      reading.current = false;
      if (readAgain.current && isCurrent() && focusedRef.current) {
        readAgain.current = false;
        void reconcile();
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    void Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, sceneScript).then(
      (value) => {
        if (isCurrent()) setRenderer(value);
      },
    );
    return () => {
      alive.current = false;
      readSequence.current++;
    };
  }, [scope]);
  useEffect(() => {
    setCaptured(null);
    setConsent(false);
  }, [modelIdentity]);
  useEffect(() => {
    if (!focused) return;
    const check = () => {
      void reconcile();
      if (!workspaceReading.current) {
        workspaceReading.current = true;
        void refreshWorkspace()
          .catch(() => {})
          .finally(() => {
            workspaceReading.current = false;
          });
      }
    };
    check();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    // Status and expiring signed URLs are read-only. No callback dispatches or retries a job.
    const timer = setInterval(
      () => {
        if (AppState.currentState === 'active' && !imageErrorRef.current) check();
      },
      pending(attempt?.status) ? 10000 : 45000,
    );
    return () => {
      listener.remove();
      clearInterval(timer);
    };
  }, [scope, focused, attempt?.status]);
  function imageFailed(key: string) {
    if (!isCurrent()) return;
    if (key.startsWith('result:')) setLoadedResult(null);
    if (!renewedLinks.current.has(key)) {
      renewedLinks.current.add(key);
      void reconcile();
    } else {
      failedLinks.current.add(key);
      setImageLoadError(true);
      setError('The picture could not open after refreshing its link. Tap Refresh to try again.');
    }
  }
  function imageLoaded(key: string) {
    if (!isCurrent()) return;
    failedLinks.current.delete(key);
    setImageLoadError(failedLinks.current.size > 0);
  }
  function retryLinks() {
    failedLinks.current.clear();
    renewedLinks.current.clear();
    setImageLoadError(false);
    void reconcile();
  }
  async function generate() {
    if (
      lock.current ||
      !context ||
      !avatar ||
      !renderer ||
      !consent ||
      !settings?.enabled ||
      settings.consent_version !== automaticImageConsent ||
      !canCapture ||
      uncertain ||
      !isCurrent()
    )
      return;
    lock.current = true;
    readSequence.current++;
    setBusy(true);
    setError('');
    try {
      const next = await submissionLoading.run('Sending your preview…', () =>
        api('request_create', {
          order_id: orderId,
          avatar: avatar.replace(/^data:image\/png;base64,/, ''),
          model,
          renderer_hash: renderer,
          consent: true,
          consent_version: automaticImageConsent,
        }),
      );
      if (isCurrent() && matchingRequestImage(next, owner, orderId)) {
        setSaved(next);
        setConsent(false);
      }
    } catch (e) {
      if (isCurrent()) {
        setUncertain(true);
        setError(
          e instanceof Error ? e.message : 'Submission unconfirmed. Check this same request.',
        );
      }
    } finally {
      lock.current = false;
      if (isCurrent()) setBusy(false);
    }
  }
  async function cancel() {
    if (lock.current || !attempt || !isCurrent()) return;
    lock.current = true;
    readSequence.current++;
    setBusy(true);
    try {
      const next = await api('request_cancel', { order_id: orderId });
      if (isCurrent() && matchingRequestImage(next, owner, orderId)) {
        setSaved(next);
        setError('');
        setUncertain(false);
        setConsent(false);
      }
    } catch (e) {
      if (isCurrent())
        setError(e instanceof Error ? e.message : 'Cancellation unconfirmed. Check status again.');
    } finally {
      lock.current = false;
      if (isCurrent()) setBusy(false);
    }
  }
  const order = data?.orders.find((value) => value.id === orderId && value.customer_id === owner);
  const snapshot =
    model.mode === 'measured'
      ? ((attempt?.binding.snapshot as AvatarBodySnapshot | undefined) ?? context?.snapshot)
      : null;
  const modelPicture =
    !focused || !canCapture || !renderer || !preference.ready ? null : avatar ? (
      <Image
        accessibilityLabel="Frozen model picture to send for this request"
        source={{ uri: avatar }}
        style={{
          width: '100%',
          height: 248,
          resizeMode: 'contain',
          borderRadius: 14,
          backgroundColor: '#F0EFEB',
        }}
      />
    ) : model.mode === 'stock' ? (
      <ApproximateModelCapture
        key={modelIdentity}
        height={248}
        form={model.form}
        shape={model.shape}
        onCapture={(png) => {
          if (isCurrent()) setCaptured({ identity: modelIdentity, png });
        }}
      />
    ) : snapshot ? (
      <AutomaticAvatarCapture
        key={modelIdentity}
        height={248}
        snapshot={snapshot}
        onCapture={(png) => {
          if (isCurrent()) setCaptured({ identity: modelIdentity, png });
        }}
      />
    ) : null;
  const mutable = !attempt && !busy && !uncertain;
  const publishedQuote =
    order?.status === 'awaiting_payment' &&
    data?.quotes.some(
      (quote) =>
        quote.id === order.quote_id &&
        quote.order_id === orderId &&
        ['published', 'approved'].includes(quote.status),
    );
  return (
    <>
      <OutfitHeader
        title=""
        backLabel="Back to request"
        onBack={() => router.dismissTo(`/order/${orderId}`)}
      />
      <ScreenHeading title="Preview outfit" subtitle="Style illustration · fit may vary" />
      {publishedQuote && (
        <TaskSection title="Your price is ready" tone="mint">
          <TextLink
            title="View request and price"
            onPress={() => router.replace(`/order/${orderId}`)}
          />
        </TaskSection>
      )}
      {!canUse ? (
        <Notice>Sign in to open this saved request.</Notice>
      ) : loading ? (
        <Notice>Opening your preview…</Notice>
      ) : null}
      {error && <Notice error>{error}</Notice>}
      {context && (
        <>
          {!attempt && (
            <TaskSection>
              <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
                {context.reference_url && (
                  <Image
                    accessibilityLabel="Original outfit photo saved with this request"
                    source={{ uri: context.reference_url }}
                    style={{ width: 76, height: 92, resizeMode: 'cover', borderRadius: 12 }}
                    onLoad={() => imageLoaded(`reference:${context.reference_id}`)}
                    onError={() => imageFailed(`reference:${context.reference_id}`)}
                  />
                )}
                <View style={{ flex: 1, gap: 4 }}>
                  <Txt variant="section">Your outfit photo</Txt>
                  <Txt muted variant="supporting">
                    {context.reference_url
                      ? `Request #${orderId.slice(-6).toUpperCase()} · Private preview`
                      : 'Photo unavailable. Refresh to try again.'}
                  </Txt>
                </View>
              </View>
            </TaskSection>
          )}
          {attempt ? (
            <TaskSection tone={attempt.status === 'ready' ? 'surface' : 'soft'}>
              <Txt accessibilityRole="header" variant="section">
                {attempt.status === 'ready' && loadedResult !== attempt.id
                  ? imageLoadError
                    ? 'The picture could not open'
                    : 'Opening your picture…'
                  : requestImageStatus(attempt.status)}
              </Txt>
              <Txt>
                {attempt.model.mode === 'stock'
                  ? `Saved standard model: ${attempt.model.form}, ${approximateModelShapeLabel(attempt.model.shape)}`
                  : 'Model made from the measurements saved with this request.'}
              </Txt>
              {attempt.status === 'ready' && attempt.url ? (
                <ReadyImage
                  ready
                  identity={JSON.stringify([scope, attempt.id, attempt.url])}
                  accessibilityLabel="Private AI-generated picture, not a fit prediction"
                  source={{ uri: attempt.url }}
                  style={{
                    width: '100%',
                    aspectRatio: Math.max(0.65, Math.min(2, resultRatio)),
                    resizeMode: 'contain',
                    backgroundColor: '#F0EFEB',
                    borderRadius: 12,
                  }}
                  onLoad={(event) => {
                    if (isCurrent()) {
                      const ratio = loadedPhotoRatio(event);
                      if (ratio) setResultRatio(ratio);
                      setLoadedResult(attempt.id);
                      imageLoaded(`result:${attempt.id}`);
                    }
                  }}
                  onError={() => imageFailed(`result:${attempt.id}`)}
                />
              ) : null}
              {attempt.status === 'ready' && loadedResult === attempt.id && (
                <>
                  <Button
                    secondary
                    icon="expandPhoto"
                    title="View full preview"
                    onPress={() => setViewing('result')}
                  />
                  <Button
                    secondary
                    title={compare ? 'Hide original photo' : 'Compare with original'}
                    onPress={() => setCompare((value) => !value)}
                  />
                  {compare &&
                    (context.reference_url ? (
                      <>
                        <Image
                          accessibilityLabel="Original outfit photo for comparison"
                          source={{ uri: context.reference_url }}
                          style={{ width: '100%', height: 300, resizeMode: 'contain' }}
                          onLoad={() => imageLoaded(`reference:${context.reference_id}`)}
                          onError={() => imageFailed(`reference:${context.reference_id}`)}
                        />
                        <Button
                          secondary
                          icon="expandPhoto"
                          title="View full original photo"
                          onPress={() => setViewing('reference')}
                        />
                      </>
                    ) : (
                      <Notice>Refresh to recover the original photo.</Notice>
                    ))}
                  <Txt muted variant="supporting">
                    Compare the neckline, sleeves, colour and hem. AI can change garment details and
                    body shape.
                  </Txt>
                </>
              )}
              {focused && attempt.status === 'ready' && viewing && (
                <PhotoViewer
                  uri={
                    viewing === 'result'
                      ? (attempt.url ?? undefined)
                      : (context.reference_url ?? undefined)
                  }
                  title={viewing === 'result' ? 'Outfit preview' : 'Original photo'}
                  label={viewing === 'result' ? 'Full outfit preview' : 'Full outfit reference'}
                  onClose={() => setViewing(null)}
                  onRetry={retryLinks}
                />
              )}
              {pending(attempt.status) && (
                <Txt muted variant="supporting">
                  Your request and price are available while we prepare the picture.
                </Txt>
              )}
              {attempt.status === 'uncertain' ? (
                <Notice>
                  The provider may still finish. No new picture will be submitted automatically.
                </Notice>
              ) : null}
              {attempt.status === 'cancelled' ? (
                <Notice>
                  This attempt stays cancelled. Opening it again will not start another picture.
                </Notice>
              ) : null}
              {attempt.status === 'expired' || attempt.status === 'failed' ? (
                <Notice>
                  Your saved request and price are still available. This screen will not start a
                  replacement picture.
                </Notice>
              ) : null}
              {pending(attempt.status) || attempt.status === 'uncertain' ? (
                <>
                  <Txt>
                    Cancelling stops this preview from being published. An already submitted
                    provider request may still finish and incur its original charge.
                  </Txt>
                  <Button
                    secondary
                    title="Cancel this picture"
                    disabled={busy}
                    onPress={() => void cancel()}
                  />
                </>
              ) : null}
            </TaskSection>
          ) : (
            <TaskSection title="Choose your model">
              {context.snapshot ? (
                <Choices
                  label="Model"
                  value={mode}
                  options={['measured', 'stock']}
                  format={(option) =>
                    option === 'stock' ? 'Standard model' : 'Request measurements'
                  }
                  disabled={!mutable || !preference.ready}
                  onChange={setMode}
                />
              ) : (
                <Txt muted variant="supporting">
                  Standard model
                </Txt>
              )}
              {modelPicture}
              {model.mode === 'stock' ? (
                <Disclosure title={`Model options · ${approximateModelShapeLabel(model.shape)}`}>
                  <Choices
                    label="Body guide"
                    value={model.form}
                    options={['feminine', 'masculine']}
                    disabled={!mutable || !preference.ready}
                    onChange={(form) => void preference.setSelection({ form, shape: 'standard' })}
                  />
                  <Choices
                    label="Shape"
                    value={model.shape}
                    options={approximateModelShapesFor(model.form)}
                    format={approximateModelShapeLabel}
                    disabled={!mutable || !preference.ready}
                    onChange={(shape) => void preference.setSelection({ form: model.form, shape })}
                  />
                  <Txt muted variant="supporting">
                    {approximateModelDisclosure}
                  </Txt>
                </Disclosure>
              ) : (
                <Txt muted variant="supporting">
                  This model uses the measurements saved with your request. Unmeasured details stay
                  generic.
                </Txt>
              )}
            </TaskSection>
          )}
          {focused && canCapture && renderer && preference.ready ? (
            <>
              {attempt && modelPicture}
              {settings?.enabled ? (
                <TaskSection title="Review and consent">
                  <Txt muted variant="supporting">
                    One picture per request. Your picture stays private.
                  </Txt>
                  <Txt>
                    {model.mode === 'stock'
                      ? 'Send your saved outfit photo and this standard model picture to FASHN for external processing. No saved body measurements are used or sent. The AI picture may change details and body shape. It cannot show fit.'
                      : automaticImageDisclosure}
                  </Txt>
                  <Txt>
                    {settings.credit_cap} provider{' '}
                    {settings.credit_cap === 1 ? 'credit' : 'credits'} per picture. No automatic
                    paid retry.
                  </Txt>
                  {!settings.dispatch_enabled ? (
                    <Notice>
                      Pictures can be saved for review, but provider processing is paused.
                    </Notice>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Switch
                      accessibilityLabel="Agree to send these two pictures to FASHN"
                      value={consent}
                      disabled={busy || uncertain}
                      onValueChange={setConsent}
                    />
                    <Txt style={{ flex: 1 }}>I agree to send these two pictures to FASHN.</Txt>
                  </View>
                  <Button
                    title={
                      busy
                        ? 'Please wait…'
                        : attempt
                          ? 'Finish sending these pictures'
                          : 'Generate preview'
                    }
                    disabled={
                      busy ||
                      uncertain ||
                      !consent ||
                      !avatar ||
                      settings.consent_version !== automaticImageConsent
                    }
                    onPress={() => void generate()}
                  />
                </TaskSection>
              ) : (
                <Notice>
                  Picture generation is not activated for this account. You can still check your
                  request and price.
                </Notice>
              )}
            </>
          ) : attempt?.status === 'uploading' ? (
            <Notice>
              These frozen pictures cannot be recaptured by this app version. Check status or cancel
              this attempt. No replacement will be submitted.
            </Notice>
          ) : null}
        </>
      )}
      {canUse && !loading && (attempt || error || imageLoadError || !context?.reference_url) && (
        <TextLink title="Refresh preview status" onPress={retryLinks} />
      )}
      <TextLink
        title="Get preview help"
        onPress={() => router.push('/help?guide=customer-preview')}
      />
    </>
  );
}
