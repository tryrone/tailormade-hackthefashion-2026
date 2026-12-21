import { submissionLoading } from '../src/submissionLoading';
import { ScreenHeading } from '../src/DesignSystem';
import { RequestPhotoCard, RequestPhotoNotes } from '../src/RequestPhotoCard';
import { TryOnDemoPanel } from '../src/TryOnDemoPanel';
import { SelectedClothsyPanel } from '../src/SelectedClothsyPanel';
import { tryOnDemoEnabled } from '../src/tryOnDemo';
import { PlacePreview } from '../src/PlacePreview';
import { brandColors } from '@tailormade/core';
import { ConfirmedReveal } from '../src/MotionFeedback';
import { useMotionPreference } from '../src/useMotionPreference';
import {
  CheckRow,
  FitChoice,
  FlowProgress,
  GarmentTiles,
  OutfitHeader,
  OutfitRow,
  ReferenceImage,
} from '../src/OutfitUI';
import { Sheet } from '../src/Sheet';
import { TaskGuide } from '../src/TaskGuide';
import {
  customerRequestSteps,
  finishCustomerReference,
  createRequestActionLock,
  createRequestScopeGuard,
  requestState,
  assertOriginalRequestReference,
  type CustomerRequestState,
} from '../src/customerRequestRecovery';
import {
  deliveryProblem,
  requestDetailsProblem,
  requestMissingMeasurements,
} from '../src/outfitFlow';
import { dressRequestsEnabled } from '../src/outfitPreviewConfig';
import { AddressEditor } from '../src/AddressEditor';
import { addressDetails } from '../src/addressModel';
import type { PlaceReference } from '../../../packages/core/src/placeLocation';
import * as Crypto from 'expo-crypto';
import { DateField } from '../src/DateField';
import { fullDate } from '../src/dates';
import { loadAddresses, addressText, type DeliveryAddress } from '../src/addresses';
import { TextLink } from '../src/ProfileUI';
import { draftAccess } from '../src/drafts';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useNavigation, useLocalSearchParams } from 'expo-router';
import { usePreventRemove } from '@react-navigation/native';
import { measurements, type Garment } from '@tailormade/core';
import { imageBytes, prepareReferencePhoto } from '../src/media';
import { Gate } from '../src/Gate';
import { useApp, service } from '../src/state';
import { Button, Card, Field, Notice, Page, Txt } from '../src/ui';
const selectedClothsyEnabled = process.env.EXPO_PUBLIC_CLOTHSY_SELECTED === 'true';
export default function Request() {
  const inspiration = useLocalSearchParams<{ title?: string; brief?: string; lookId?: string }>();
  const reducedMotion = useMotionPreference();
  const { data, command, refresh, demo, session, draftScope } = useApp(),
    [showAddresses, setShowAddresses] = useState(false),
    [garment, setGarment] = useState<Garment>('shirt'),
    [fit, setFit] = useState('regular'),
    [title, setTitle] = useState(inspiration.title || ''),
    [brief, setBrief] = useState(inspiration.brief || ''),
    [inspirationLookId, setInspirationLookId] = useState(inspiration.lookId || ''),
    [preferences, setPreferences] = useState(''),
    [budget, setBudget] = useState(''),
    [date, setDate] = useState(''),
    [address, setAddress] = useState(''),
    [confirmed, setConfirmed] = useState(false),
    [image, setImage] = useState<ImagePicker.ImagePickerAsset | null>(null),
    [created, setCreated] = useState<string | null>(null);
  const { readDraft, writeDraft, registerDraftFlusher } = draftAccess(draftScope);
  const referenceOwner = JSON.stringify([
    session?.user.id,
    data?.profile.id,
    demo,
    draftScope?.epoch,
  ]);
  const requestScope = useRef(createRequestScopeGuard(referenceOwner));
  requestScope.current.update(referenceOwner);
  useEffect(() => () => requestScope.current.invalidate(), []);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigation = useNavigation();
  const allowLeave = useRef(false);
  const savingBeforeLeave = useRef(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [hydrating, setHydrating] = useState(true);
  const [error, setError] = useState('');
  const actionLock = useRef(createRequestActionLock());
  const action = {
    failed: Boolean(error),
    message: error,
    run: (work: () => Promise<unknown>, loadingLabel?: string) =>
      actionLock.current.run(async () => {
        const scope = requestScope.current.capture();
        setBusy(true);
        setError('');
        try {
          if (loadingLabel) await submissionLoading.run(loadingLabel, work);
          else await work();
        } catch (e) {
          if (!scope.isCurrent()) return;
          const message =
            e instanceof Error
              ? e.message
              : typeof e === 'object' && e && 'message' in e
                ? String(e.message)
                : 'We could not finish. Try again with this same request.';
          setError(message);
          AccessibilityInfo.announceForAccessibility(message);
        } finally {
          if (scope.isCurrent()) setBusy(false);
        }
      }),
  };
  const [imageOwner, setImageOwner] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [reviewEdit, setReviewEdit] = useState<'outfit' | 'fit' | 'delivery' | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const errorTargets = useRef<Record<string, View | null>>({});
  function showError(key: string, message: string) {
    setFieldErrors({ [key]: message });
    AccessibilityInfo.announceForAccessibility(message);
    requestAnimationFrame(() => {
      const target = errorTargets.current[key];
      if (Platform.OS === 'web') target?.focus();
      else {
        const node = findNodeHandle(target);
        if (node) AccessibilityInfo.setAccessibilityFocus(node);
      }
    });
  }
  function editSection(section: NonNullable<typeof reviewEdit>) {
    setReviewEdit(section);
    setStep(section === 'outfit' ? 0 : 1);
  }

  const [sent, setSent] = useState<string | null>(null);
  const sentHeading = useRef<View>(null);
  useEffect(() => {
    if (!sent) return;
    const frame = requestAnimationFrame(() => {
      if (Platform.OS === 'web') sentHeading.current?.focus();
      else
        AccessibilityInfo.announceForAccessibility(
          'Request sent. We’ll review your outfit and prepare a price.',
        );
    });
    return () => cancelAnimationFrame(frame);
  }, [sent]);
  const [needsOriginal, setNeedsOriginal] = useState(false);
  const [selectedAddress, setSelectedAddress] = useState<DeliveryAddress | undefined>();
  const [editSelected, setEditSelected] = useState(false);
  const draftReady = useRef(false);
  const completed = useRef(false);
  const [deliveryLocation, setDeliveryLocation] = useState<PlaceReference | null>(null);
  const uploadAttempt = useRef<string | null>(null);
  const submission = useRef<Record<string, unknown> | null>(null);
  const draftKey = !demo && data?.profile.id ? `${data.profile.id}.request` : null;
  useEffect(() => {
    let active = true;
    const scope = requestScope.current.capture();
    actionLock.current = createRequestActionLock();
    allowLeave.current = false;
    savingBeforeLeave.current = false;
    draftReady.current = false;
    setHydrating(true);
    completed.current = false;
    submission.current = null;
    uploadAttempt.current = null;
    setCreated(null);
    setSent(null);
    setNeedsOriginal(false);
    setImage(null);
    setImageOwner(null);
    setStep(0);
    setReviewEdit(null);
    setConfirmed(false);
    setGarment('shirt');
    setFit('regular');
    setTitle(inspiration.title || '');
    setBrief(inspiration.brief || '');
    setInspirationLookId(inspiration.lookId || '');
    setPreferences('');
    setBudget('');
    setDate('');
    setAddress('');
    setDeliveryLocation(null);
    setSelectedAddress(undefined);
    setFieldErrors({});
    setError('');
    setBusy(false);
    if (draftKey)
      void readDraft<Record<string, any>>(draftKey).then((d) => {
        if (!active || !scope.isCurrent()) return;
        if (d) {
          setStep(d.created || d.submission ? 2 : Math.max(0, Math.min(2, Number(d.step) || 0)));
          setConfirmed(Boolean(d.submission?.confirmed));
          setGarment(d.garment ?? 'shirt');
          setFit(d.fit ?? 'regular');
          setTitle(d.title ?? '');
          setInspirationLookId(d.inspirationLookId ?? '');
          setBrief(d.brief ?? '');
          setPreferences(d.preferences ?? '');
          setBudget(d.budget ?? '');
          setDate(d.date ?? '');
          setAddress(d.address ?? '');
          setDeliveryLocation(d.deliveryLocation ?? null);
          setSelectedAddress(d.selectedAddress);
          setCreated(d.created ?? null);
          submission.current = d.submission ?? null;
          uploadAttempt.current = d.uploadAttempt ?? null;
          if (d.image?.uri && !(Platform.OS === 'web' && d.image.uri.startsWith('blob:'))) {
            setImage(d.image);
            setImageOwner(referenceOwner);
          }
        }
        if (!d?.address) {
          void loadAddresses()
            .then((addresses) => {
              if (!active || !scope.isCurrent() || !addresses.length || latestDraft.current.address)
                return;
              setAddress(addressText(addresses[0]));
              setDeliveryLocation(addresses[0].location ?? null);
              setSelectedAddress(addresses[0]);
            })
            .catch(() => {});
        }
        draftReady.current = true;
        setHydrating(false);
      });
    else setHydrating(false);
    return () => {
      active = false;
    };
  }, [draftKey, referenceOwner, draftScope]);
  useEffect(() => {
    if (!draftReady.current || !draftKey || completed.current) return;
    const scope = requestScope.current.capture();
    const timer = setTimeout(() => {
      if (!scope.isCurrent() || completed.current || !draftReady.current) return;
      void writeDraft(draftKey, {
        step,
        garment,
        fit,
        title,
        inspirationLookId,
        brief,
        preferences,
        budget,
        date,
        address,
        deliveryLocation,
        selectedAddress,
        created,
        submission: submission.current,
        uploadAttempt: uploadAttempt.current,
        image,
      }).catch(() => {});
    }, 400);
    autosaveTimer.current = timer;
    return () => clearTimeout(timer);
  }, [
    draftKey,
    step,
    garment,
    fit,
    title,
    inspirationLookId,
    brief,
    preferences,
    budget,
    date,
    address,
    deliveryLocation,
    selectedAddress,
    created,
    image,
  ]);
  const latestDraft = useRef({
    step,
    garment,
    fit,
    title,
    inspirationLookId,
    brief,
    preferences,
    budget,
    date,
    address,
    deliveryLocation,
    selectedAddress,
    created,
    image,
  });
  latestDraft.current = {
    step,
    garment,
    fit,
    title,
    inspirationLookId,
    brief,
    preferences,
    budget,
    date,
    address,
    deliveryLocation,
    selectedAddress,
    created,
    image,
  };
  useEffect(() => {
    if (!draftKey) return;
    const scope = requestScope.current.capture();
    return registerDraftFlusher(() =>
      !scope.isCurrent() || completed.current || !draftReady.current
        ? Promise.resolve()
        : writeDraft(draftKey, {
            ...latestDraft.current,
            submission: submission.current,
            uploadAttempt: uploadAttempt.current,
          }),
    );
  }, [draftKey, draftScope]);
  usePreventRemove(
    Boolean(draftKey && session?.user.id === data?.profile.id && !hydrating && !sent),
    (event) => {
      const scope = requestScope.current.capture();
      // Account changes/sign-out and completed requests must not recreate a draft.
      if (
        !scope.isCurrent() ||
        allowLeave.current ||
        completed.current ||
        !draftReady.current ||
        !draftKey
      ) {
        // Re-dispatch the hook's original action, which carries its visited-route marker.
        navigation.dispatch(event.data.action);
        return;
      }
      if (busyRef.current || savingBeforeLeave.current) {
        setError('Please wait for this step to finish, then go back.');
        return;
      }
      savingBeforeLeave.current = true;
      setBusy(true);
      setError('');
      void (async () => {
        try {
          // Save the latest input, not the older debounced render. No business command is sent.
          const snapshot = () => ({
            ...latestDraft.current,
            submission: submission.current,
            uploadAttempt: uploadAttempt.current,
          });
          let saved = snapshot();
          await writeDraft(draftKey, saved);
          scope.assertCurrent();
          if (JSON.stringify(saved) !== JSON.stringify(snapshot())) {
            saved = snapshot();
            await writeDraft(draftKey, saved);
            scope.assertCurrent();
          }
          if (JSON.stringify(saved) !== JSON.stringify(snapshot()))
            throw new Error(
              'Your details changed while saving. Please go back again to keep the latest changes.',
            );
          if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
          allowLeave.current = true;
          navigation.dispatch(event.data.action);
        } catch (e) {
          if (!scope.isCurrent()) return;
          const message =
            e instanceof Error
              ? e.message
              : 'Your draft could not be saved. Stay here and try Back again.';
          setError(message);
          AccessibilityInfo.announceForAccessibility(message);
        } finally {
          if (scope.isCurrent()) {
            savingBeforeLeave.current = false;
            setBusy(false);
          }
        }
      })();
    },
  );
  async function saveDraft() {
    if (!draftKey || completed.current) return;
    await writeDraft(draftKey, {
      ...latestDraft.current,
      submission: submission.current,
      uploadAttempt: uploadAttempt.current,
    });
  }
  function openSavedDetails(path: '/measurements' | '/profile/details') {
    void action.run(async () => {
      const scope = requestScope.current.capture();
      await saveDraft();
      scope.assertCurrent();
      router.push(path);
    });
  }
  const previewValues = data?.measurement?.values_cm ?? {};
  const missing = requestMissingMeasurements(data?.measurement?.values_cm ?? {}, garment);
  const detailsProblem = requestDetailsProblem(
    data?.profile,
    previewValues,
    garment,
    selectedAddress,
  );
  async function choose() {
    const scope = requestScope.current.capture();
    const p = await ImagePicker.requestMediaLibraryPermissionsAsync();
    scope.assertCurrent();
    if (!p.granted)
      throw new Error('Photo access was denied. You can enable it in device settings.');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    scope.assertCurrent();
    if (!result.canceled) {
      const selected = await prepareReferencePhoto(result.assets[0]);
      scope.assertCurrent();
      if (!submission.current?.reference_upload_id) uploadAttempt.current = null;
      setImage(selected);
      setNeedsOriginal(false);
      setImageOwner(referenceOwner);
      setFieldErrors({});
    }
  }
  async function submit() {
    const scope = requestScope.current.capture();
    if (demo)
      throw new Error('Sample preview cannot submit requests. Connect a backend and sign in.');
    if (!draftKey || session?.user.id !== data?.profile.id)
      throw new Error('Sign in before submitting.');
    const recovering = Boolean(created || submission.current);
    if (!recovering && (!image || imageOwner !== referenceOwner))
      throw new Error('Choose an outfit photo for this account first.');
    if (!recovering && detailsProblem) throw new Error(detailsProblem);
    if (!recovering && !confirmed) throw new Error('Confirm your measurements.');
    if (!recovering && missing.length) throw new Error('Complete the required measurements first.');
    if (
      !recovering &&
      (!Number.isFinite(Number(budget)) ||
        Number(budget) <= 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        address.trim().length < 10)
    )
      throw new Error('Enter a positive budget, delivery date, and full address.');
    // Freeze input and IDs before network work. Every continuation checks the account generation.
    const selectedImage = imageOwner === referenceOwner ? image : null;
    const frozenDraft = { ...latestDraft.current };
    // An unsent draft from an earlier version may still point to the original HEIC file.
    const reference =
      selectedImage && !recovering ? await prepareReferencePhoto(selectedImage) : selectedImage;
    scope.assertCurrent();
    if (reference !== selectedImage) setImage(reference);
    const uploadId = String(
      submission.current?.reference_upload_id ?? uploadAttempt.current ?? Crypto.randomUUID(),
    );
    uploadAttempt.current = uploadId;
    let bytes: ArrayBuffer | null = null;
    const contentType = reference?.mimeType ?? 'image/jpeg';
    async function originalPhoto() {
      if (!reference) {
        setNeedsOriginal(recovering);
        throw new Error('Choose the same original photo to finish this saved request.');
      }
      bytes ??= await imageBytes(reference.uri);
      scope.assertCurrent();
      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(contentType) ||
        !bytes.byteLength ||
        bytes.byteLength > 8 * 1024 * 1024
      )
        throw new Error('Choose a JPEG, PNG, or WebP under 8 MB.');
      const digest = await Crypto.digest(
        Crypto.CryptoDigestAlgorithm.SHA256,
        new Uint8Array(bytes),
      );
      scope.assertCurrent();
      return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
    }
    let orderId = created;
    if (!orderId && !submission.current) {
      const hash = await originalPhoto();
      scope.assertCurrent();
      submission.current ??= {
        garment,
        title,
        ...(inspirationLookId ? { inspiration_look_id: inspirationLookId } : {}),
        fit,
        brief,
        preferences,
        budget_kobo: Math.round(Number(budget) * 100),
        desired_date: date,
        address,
        delivery_details: selectedAddress,
        ...(deliveryLocation ? { delivery_location: deliveryLocation } : {}),
        confirmed,
        request_id: Crypto.randomUUID(),
        measurement_version_id: data?.measurement?.id,
        reference_upload_id: uploadId,
        reference_sha256: hash,
        reference_content_type: contentType,
      };
    }
    const frozenSubmission = submission.current;
    const modern = Boolean(frozenSubmission?.reference_upload_id);
    const recovery = {
      ...frozenDraft,
      submission: frozenSubmission,
      uploadAttempt: uploadId,
      image: reference,
    };
    let remote: CustomerRequestState | null = null;
    if (!orderId) {
      await writeDraft(draftKey, recovery);
      scope.assertCurrent();
      try {
        const result = modern
          ? await service.command('request_draft', frozenSubmission!)
          : await command('request', frozenSubmission!); // Deliberate recovery for already-started legacy submissions.
        scope.assertCurrent();
        if (modern) remote = requestState(result);
        orderId = modern ? remote!.id : (result as { id: string }).id;
        if (!orderId) throw new Error('We could not confirm this request. Try again.');
        setCreated(orderId);
      } catch (error) {
        scope.assertCurrent();
        const code = (error as { code?: string }).code;
        // Never discard an ambiguous identity. A gated retry can refer to an existing draft.
        if (code && ['P0001', '42501', '23503', '23514'].includes(code)) {
          let absent = !modern;
          if (modern) {
            try {
              const recovered = (await service.command('request_status', {
                draft_request_id: frozenSubmission!.request_id,
              })) as { state?: string };
              scope.assertCurrent();
              absent = recovered.state === 'missing';
            } catch {
              scope.assertCurrent();
            }
          }
          if (absent) {
            submission.current = null;
            await writeDraft(draftKey, { ...recovery, submission: null });
            scope.assertCurrent();
          }
        }
        throw error;
      }
    } else if (modern) {
      remote = requestState(
        await service.command('request_status', { order_id: orderId }),
        orderId,
      );
      scope.assertCurrent();
    }
    if (remote?.state === 'abandoned')
      throw new Error('This draft was replaced. Edit it and check your details again.');
    await finishCustomerReference({
      persist: async () => {
        scope.assertCurrent();
        await writeDraft(draftKey, { ...recovery, created: orderId });
        scope.assertCurrent();
      },
      upload: async () => {
        scope.assertCurrent();
        // A committed attachment or finalization survives loss of the local picker URI.
        if (modern && remote?.reference_id) return;
        try {
          const hash = await originalPhoto();
          scope.assertCurrent();
          if (modern) assertOriginalRequestReference(frozenSubmission!, hash, contentType);
        } catch (error) {
          if (scope.isCurrent()) setNeedsOriginal(true);
          throw error;
        }
        await service.upload(orderId!, bytes!, contentType, 'reference', uploadId);
        scope.assertCurrent();
      },
      finalize: async () => {
        if (!modern || remote?.state === 'finalized') return;
        scope.assertCurrent();
        remote = requestState(
          await service.command('request_finalize', { order_id: orderId }),
          orderId!,
        );
        scope.assertCurrent();
        if (remote.state !== 'finalized')
          throw new Error('Your request is still a draft. Try sending it again.');
      },
      refresh: async () => {
        scope.assertCurrent();
        await refresh();
        scope.assertCurrent();
      },
    });
    scope.assertCurrent();
    // Block both already-scheduled timers and registered flushers before clearing the draft.
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    completed.current = true;
    draftReady.current = false;
    try {
      await writeDraft(draftKey, null);
    } catch (error) {
      scope.assertCurrent();
      completed.current = false;
      draftReady.current = true;
      throw error;
    }
    scope.assertCurrent();
    setSent(orderId);
  }
  async function editPrivateDraft() {
    const scope = requestScope.current.capture();
    if (!draftKey || !submission.current?.reference_upload_id) return;
    const result = (await service.command(
      'request_abandon',
      created ? { order_id: created } : { draft_request_id: submission.current.request_id },
    )) as { state?: string };
    scope.assertCurrent();
    if (result.state !== 'abandoned' && result.state !== 'missing')
      throw new Error('We could not confirm the draft change. Try again with this same request.');
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    await writeDraft(draftKey, {
      ...latestDraft.current,
      created: null,
      submission: null,
      uploadAttempt: null,
      step: 1,
    });
    scope.assertCurrent();
    submission.current = null;
    uploadAttempt.current = null;
    setCreated(null);
    setConfirmed(false);
    setStep(1);
  }
  async function openAddresses() {
    setEditSelected(false);
    setShowAddresses(true);
  }
  async function next() {
    if (step === 0 && !image) {
      showError('photo', 'Add a reference photo to continue.');
      return;
    }
    if (step === 1 && reviewEdit !== 'fit') {
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const error = deliveryProblem(budget, date, address, today);
      if (error) {
        showError(
          error.includes('budget') ? 'budget' : error.includes('date') ? 'date' : 'address',
          error,
        );
        return;
      }
    }
    setFieldErrors({});
    setStep((v) => (reviewEdit ? 2 : Math.min(2, v + 1)));
    setReviewEdit(null);
  }

  const saveAndLeave = () =>
    void action.run(async () => {
      const scope = requestScope.current.capture();
      if (draftKey)
        await writeDraft(draftKey, {
          ...latestDraft.current,
          submission: submission.current,
          uploadAttempt: uploadAttempt.current,
        });
      scope.assertCurrent();
      allowLeave.current = true;
      router.replace('/');
    });

  const recovering = Boolean(created || submission.current);
  const submitting = step === 2 || Boolean(created);
  const sentHasPhoto = Boolean(submission.current?.reference_upload_id);
  return (
    <Gate>
      <Page
        task
        resetKey={sent ? 'sent' : step}
        footer={
          sent ? undefined : (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {(reviewEdit || step === 1) && !recovering && (
                <View style={{ flex: 1 }}>
                  <Button
                    secondary
                    title="Back"
                    icon="back"
                    disabled={busy}
                    onPress={() => {
                      setStep((v) => (reviewEdit ? 2 : v - 1));
                      setReviewEdit(null);
                    }}
                  />
                </View>
              )}
              <View style={{ flex: 2 }}>
                <Button
                  title={
                    busy || hydrating
                      ? hydrating
                        ? 'Opening draft…'
                        : submitting
                          ? 'Sending your request…'
                          : 'Please wait…'
                      : created
                        ? 'Finish sending photo'
                        : submission.current
                          ? 'Check and finish request'
                          : step === 2
                            ? 'Send request for price'
                            : reviewEdit
                              ? 'Save changes'
                              : step === 0
                                ? 'Next: needed details'
                                : 'Check my request'
                  }
                  disabled={
                    busy ||
                    hydrating ||
                    (step === 2 &&
                      !created &&
                      !submission.current &&
                      (Boolean(detailsProblem) || !image || !confirmed))
                  }
                  onPress={() =>
                    void action.run(
                      submitting ? submit : next,
                      submitting ? 'Sending your request…' : undefined,
                    )
                  }
                />
              </View>
            </View>
          )
        }
      >
        <OutfitHeader
          title={sent || step === 2 || reviewEdit ? '' : 'Have it made'}
          backLabel="Back to home"
          fallback="/"
          action={
            !sent && !busy && !hydrating ? (
              <TextLink title="Save and leave" onPress={saveAndLeave} />
            ) : undefined
          }
        />
        {sent ? (
          <>
            <ConfirmedReveal reduced={reducedMotion}>
              <View ref={sentHeading} focusable tabIndex={-1} style={{ gap: 16 }}>
                <ScreenHeading
                  title="Request sent"
                  subtitle="We’ll review your outfit and prepare a price."
                />
                <Notice tone="success">
                  Request #{sent.slice(-6).toUpperCase()} · Awaiting price · No payment taken
                </Notice>
              </View>
            </ConfirmedReveal>
            <Button title="View request" onPress={() => router.replace(`/order/${sent}`)} />
            {sentHasPhoto && (
              <Button
                secondary
                title="Preview outfit"
                onPress={() => router.replace(`/order/${sent}/picture`)}
              />
            )}
          </>
        ) : hydrating ? (
          <Notice>Opening your saved request…</Notice>
        ) : (
          <>
            <FlowProgress step={step} labels={customerRequestSteps} />
            {step === 0 && (
              <Txt muted variant="supporting">
                Show us the look. We’ll help you make it yours.
              </Txt>
            )}
            {reviewEdit && (
              <ScreenHeading
                title={
                  reviewEdit === 'outfit'
                    ? 'Edit outfit'
                    : reviewEdit === 'fit'
                      ? 'Edit fit and measurements'
                      : 'Edit budget and delivery'
                }
              />
            )}
            {step === 1 && !reviewEdit && <TaskGuide guide="customer-request" compact />}
            {step === 2 && (
              <ScreenHeading
                title="Check your request"
                subtitle="Review your details before asking for a price."
              />
            )}
            {!error && recovering && !busy && (
              <Notice>Continue here to finish sending your saved request.</Notice>
            )}
            {submission.current?.reference_upload_id && (
              <Button
                secondary
                title="Edit this draft"
                disabled={busy}
                onPress={() => void action.run(editPrivateDraft)}
              />
            )}
            {step === 0 && (
              <>
                <View
                  ref={(node) => {
                    errorTargets.current.photo = node;
                  }}
                  focusable
                  tabIndex={-1}
                  style={{ gap: 10 }}
                >
                  <RequestPhotoCard
                    uri={image?.uri}
                    busy={busy}
                    onChoose={() => void action.run(choose)}
                    onRemove={() => setImage(null)}
                  />
                  {fieldErrors.photo && (
                    <Txt
                      accessibilityRole="alert"
                      style={{ color: brandColors.danger }}
                      variant="supporting"
                    >
                      {fieldErrors.photo}
                    </Txt>
                  )}
                </View>
                {selectedClothsyEnabled && image && !recovering && !reviewEdit && (
                  <SelectedClothsyPanel
                    key={JSON.stringify([referenceOwner, image.uri])}
                    image={image}
                    busy={busy}
                    onQuote={() => void action.run(next)}
                  />
                )}
                {!selectedClothsyEnabled && tryOnDemoEnabled && image && !recovering && !reviewEdit && (
                  <TryOnDemoPanel
                    key={JSON.stringify([referenceOwner, image.uri])}
                    uri={image.uri}
                    busy={busy}
                    onQuote={() => void action.run(next)}
                  />
                )}
                <RequestPhotoNotes
                  detail={brief || preferences}
                  onPress={() => setDetailsOpen(true)}
                />
                <TaskGuide guide="customer-request" compact />
                <Sheet
                  open={detailsOpen}
                  title="Outfit details (optional)"
                  onClose={() => setDetailsOpen(false)}
                >
                  <Field
                    label="What should the tailor know?"
                    value={brief}
                    onChangeText={setBrief}
                    multiline
                  />
                  <Field
                    label="Colour, fabric, and other preferences"
                    value={preferences}
                    onChangeText={setPreferences}
                    multiline
                  />
                  <Button title="Done" onPress={() => setDetailsOpen(false)} />
                </Sheet>
              </>
            )}
            {step === 1 && (
              <>
                {reviewEdit !== 'delivery' && (
                  <>
                    {image && <ReferenceImage uri={image.uri} label="Your outfit photo" />}
                    <GarmentTiles
                      value={garment}
                      options={
                        dressRequestsEnabled
                          ? ['shirt', 'trousers', 'matching_set', 'dress']
                          : ['shirt', 'trousers', 'matching_set']
                      }
                      onChange={(value) => {
                        setGarment(value);
                        setConfirmed(false);
                      }}
                    />
                    <FitChoice
                      value={fit}
                      onChange={(value) => {
                        setFit(value);
                        setConfirmed(false);
                      }}
                    />

                    <OutfitRow
                      title="My measurements"
                      description={
                        missing.length
                          ? 'Add the missing measurements'
                          : 'Saved. Review or change them'
                      }
                      onPress={() => openSavedDetails('/measurements')}
                    />
                    {detailsProblem && <Notice>{detailsProblem}</Notice>}
                    {detailsProblem && (
                      <TextLink
                        title="Check personal details"
                        onPress={() => openSavedDetails('/profile/details')}
                      />
                    )}
                  </>
                )}
                {reviewEdit !== 'fit' && (
                  <>
                    <View
                      ref={(node) => {
                        errorTargets.current.budget = node;
                      }}
                      focusable
                      tabIndex={-1}
                      style={{
                        padding: 18,
                        borderRadius: 24,
                        borderWidth: 1,
                        borderColor: brandColors.line,
                        backgroundColor: brandColors.surface,
                      }}
                    >
                      <Field
                        label="Budget (₦)"
                        value={budget}
                        onChangeText={setBudget}
                        keyboardType="decimal-pad"
                      />
                      {fieldErrors.budget && (
                        <Txt
                          accessibilityRole="alert"
                          variant="supporting"
                          style={{ color: brandColors.danger }}
                        >
                          {fieldErrors.budget}
                        </Txt>
                      )}
                    </View>
                    <View
                      ref={(node) => {
                        errorTargets.current.date = node;
                      }}
                      focusable
                      tabIndex={-1}
                      style={{
                        padding: 18,
                        borderRadius: 24,
                        borderWidth: 1,
                        borderColor: brandColors.line,
                        backgroundColor: brandColors.surface,
                      }}
                    >
                      <DateField
                        label="Preferred delivery date"
                        value={date}
                        onChangeText={setDate}
                        hint="This is a preferred date, not a promise. We will confirm the date with your price."
                      />
                      {fieldErrors.date && (
                        <Txt
                          accessibilityRole="alert"
                          variant="supporting"
                          style={{ color: brandColors.danger }}
                        >
                          {fieldErrors.date}
                        </Txt>
                      )}
                    </View>
                    <View
                      ref={(node) => {
                        errorTargets.current.address = node;
                      }}
                      focusable
                      tabIndex={-1}
                      style={{ gap: 10 }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <Txt style={{ fontWeight: '600' }}>Delivery address</Txt>
                        <TextLink
                          title={address ? 'Change address' : 'Use a saved address'}
                          onPress={() => void action.run(openAddresses)}
                        />
                      </View>
                      {address ? (
                        <Card>
                          {selectedAddress?.location && !selectedAddress.street ? (
                            <PlacePreview placeId={selectedAddress.location.place_id} />
                          ) : (
                            <Txt>{address}</Txt>
                          )}
                        </Card>
                      ) : (
                        <>
                          <Txt muted variant="supporting">
                            Choose a saved address or add a new one. You can save it for next time.
                          </Txt>
                          <Button
                            secondary
                            title="Add address"
                            onPress={() => {
                              setEditSelected(false);
                              setShowAddresses(true);
                            }}
                          />
                        </>
                      )}
                      {fieldErrors.address && (
                        <Txt
                          accessibilityRole="alert"
                          variant="supporting"
                          style={{ color: brandColors.danger }}
                        >
                          {fieldErrors.address}
                        </Txt>
                      )}
                    </View>
                  </>
                )}
              </>
            )}
            {step === 2 && (
              <>
                {image && (
                  <ReferenceImage
                    uri={image.uri}
                    label="Reference photo summary"
                    width="100%"
                    height={188}
                  />
                )}
                <ReviewSection
                  title="Outfit"
                  onEdit={recovering ? undefined : () => editSection('outfit')}
                >
                  <Txt style={{ textTransform: 'capitalize' }}>{garment.replaceAll('_', ' ')}</Txt>
                  {!!brief && (
                    <Txt muted variant="supporting">
                      {brief}
                    </Txt>
                  )}
                  {!!preferences && (
                    <Txt muted variant="supporting">
                      {preferences}
                    </Txt>
                  )}
                  {needsOriginal && !busy && (
                    <Button
                      secondary
                      title="Select the original photo again"
                      onPress={() => void action.run(choose)}
                    />
                  )}
                </ReviewSection>
                <ReviewSection
                  title="Fit and measurements"
                  onEdit={recovering ? undefined : () => editSection('fit')}
                >
                  <Txt style={{ textTransform: 'capitalize' }}>{fit} fit</Txt>
                  {missing.length && !recovering ? (
                    <>
                      <Txt muted>
                        Still needed: {missing.map((key) => measurements[key][0]).join(', ')}.
                      </Txt>
                      <TextLink
                        title="Complete measurements"
                        onPress={() => openSavedDetails('/measurements')}
                      />
                    </>
                  ) : (
                    <Txt muted variant="supporting">
                      {recovering
                        ? 'Uses measurements saved with the request.'
                        : 'Uses your saved measurements.'}
                    </Txt>
                  )}
                  {!recovering && (
                    <CheckRow
                      label="I have checked my measurements"
                      checked={confirmed}
                      onChange={setConfirmed}
                    />
                  )}
                </ReviewSection>
                <ReviewSection
                  title="Budget and delivery"
                  onEdit={recovering ? undefined : () => editSection('delivery')}
                >
                  <Txt>
                    ₦{Number(budget).toLocaleString()} · {fullDate(date)}
                  </Txt>
                  {selectedAddress?.location && !selectedAddress.street ? (
                    <PlacePreview placeId={selectedAddress.location.place_id} />
                  ) : (
                    <Txt muted variant="supporting">
                      {address}
                    </Txt>
                  )}
                </ReviewSection>
                {!recovering && (
                  <ReviewSection
                    title="Contact details"
                    onEdit={() => openSavedDetails('/profile/details')}
                  >
                    <Txt muted variant="supporting">
                      {detailsProblem || data?.profile.name || 'Saved contact details'}
                    </Txt>
                  </ReviewSection>
                )}
                <Notice>No payment now. We’ll review your request and share a price.</Notice>
              </>
            )}
            {action.failed && Boolean(action.message) && (
              <Notice error>
                {action.message}
                {created || submission.current
                  ? ' Your request is kept here. Use the button below to continue with the same request.'
                  : ''}
              </Notice>
            )}
          </>
        )}
        {showAddresses && (
          <AddressEditor
            context="request"
            initial={
              editSelected
                ? selectedAddress ||
                  addressDetails({ recipient: data?.profile.name || '', street: address })
                : undefined
            }
            chooseSaved={!editSelected}
            onClose={() => setShowAddresses(false)}
            onUse={(a) => {
              setAddress(addressText(a));
              setDeliveryLocation(a.location || null);
              setSelectedAddress(a);
              setShowAddresses(false);
            }}
          />
        )}
      </Page>
    </Gate>
  );
}

function ReviewSection({
  title,
  onEdit,
  children,
}: {
  title: string;
  onEdit?: () => void;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{ gap: 5, borderBottomWidth: 1, borderColor: brandColors.line, paddingBottom: 12 }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          minHeight: 32,
        }}
      >
        <Txt accessibilityRole="header" variant="section" style={{ flexShrink: 1 }}>
          {title}
        </Txt>
        {onEdit && (
          <TextLink
            title="Edit"
            accessibilityLabel={`Edit ${title.toLowerCase()}`}
            onPress={onEdit}
          />
        )}
      </View>
      {children}
    </View>
  );
}
