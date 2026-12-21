import { showFeedback } from '../src/feedback';
import {
  ScreenHeading,
  TaskSection,
  ArtBanner,
  EmptyArtwork,
  SectionHeading,
} from '../src/DesignSystem';
import { StyleLookArt } from '../src/StyleLookArt';
import { FlowProgress, OutfitRow } from '../src/OutfitUI';
import { PhotoViewer } from '../src/PhotoViewer';
import { TextLink } from '../src/ProfileUI';
import { stylistErrorMessage } from '../src/stylistPresentation';
import { DateField } from '../src/DateField';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { money, retailerUrl } from '@tailormade/core';
import { Gate } from '../src/Gate';
import { useApp } from '../src/state';
import { useStylist, stylistService } from '../src/useStylist';
import { imageBytes, prepareReferencePhoto } from '../src/media';
import { OutfitHeader } from '../src/OutfitUI';
import { draftAccess } from '../src/drafts';
import {
  Button,
  Card,
  Disclosure,
  Field,
  Heading,
  Notice,
  Page,
  PreviewNote,
  Status,
  Txt,
  useAction,
  light as c,
} from '../src/ui';

type Draft = {
  id: string;
  title: string;
  brief: string;
  size: string;
  budget: string;
  date: string;
  referenceUrl: string;
  referencePath?: string;
  stage?: number;
};
const detailStatus = {
  requested: {
    title: 'The studio is reviewing your brief',
    detail: 'We’ll let you know when your shortlist is ready.',
  },
  options_ready: {
    title: 'Your shortlist is ready',
    detail: 'Review the options and check sizing and availability with the retailer.',
  },
  selected: {
    title: 'Your choice is saved',
    detail: 'Open your shortlist to revisit the option you selected.',
  },
  closed: {
    title: 'This search is closed',
    detail: 'You can still view your brief, shortlist and conversation.',
  },
};

const sourcingDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const blank = (): Draft => ({
  id: Crypto.randomUUID(),
  stage: 0,
  title: '',
  brief: '',
  size: '',
  budget: '',
  date: '',
  referenceUrl: '',
});
function referenceProblem(draft: Draft) {
  const missingTitle = draft.title.trim().length < 3;
  const missingBrief = draft.brief.trim().length < 5;
  if (missingTitle && missingBrief)
    return 'Enter a title and describe what you like about the outfit.';
  if (missingTitle) return 'Enter a title of at least 3 characters.';
  if (missingBrief) return 'Describe what you like about the outfit in at least 5 characters.';
  if (draft.referenceUrl && !retailerUrl(draft.referenceUrl)) return 'Use an HTTPS reference link.';
  return '';
}

function preferencesProblem(draft: Draft) {
  const amount = Number(draft.budget.replaceAll(',', ''));
  if (!draft.size.trim()) return 'Enter your usual size.';
  if (!Number.isFinite(amount) || amount < 1) return 'Enter a maximum budget of at least ₦1.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return 'Choose a needed-by date.';
  return '';
}
export default function Sourcing() {
  const params = useLocalSearchParams<{
    id?: string;
    look?: string;
    new?: string;
    view?: string;
    option?: string;
  }>();
  const { data, demo, draftScope } = useApp();
  const { workspace, loading, error, refresh, loadMore, command } = useStylist(params.id);
  const action = useAction();
  const [draft, setDraft] = useState<Draft>(blank),
    [message, setMessage] = useState(''),
    [newRequest, setNewRequest] = useState(false),
    [photo, setPhoto] = useState<string>();
  const dismissValidation = useRef<(() => void) | undefined>(undefined);
  useFocusEffect(useCallback(() => () => dismissValidation.current?.(), []));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const owner = JSON.stringify([data?.profile.id, demo, draftScope?.epoch]);
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const [ready, setReady] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [draftEpoch, setDraftEpoch] = useState(0);
  useEffect(() => {
    let active = true;
    setReady(false);
    setDraftError('');
    setDraft(blank());
    setPhoto(undefined);
    if (demo || !data || !draftScope) {
      setReady(true);
      return;
    }
    const scope = draftAccess(draftScope);
    const key = data.profile.id + '.sourcing';
    void scope
      .readDraft<Draft>(key)
      .then((value) => {
        if (active && value) setDraft(value);
      })
      .catch(() => {
        if (active)
          setDraftError('Your saved sourcing draft could not be loaded. Retry before submitting.');
      })
      .finally(() => {
        if (active) setReady(true);
      });
    const unregister = scope.registerDraftFlusher(async () =>
      scope.writeDraft(key, draftRef.current),
    );
    return () => {
      active = false;
      unregister();
    };
  }, [owner, draftScope, draftEpoch]);
  useEffect(() => {
    if (!ready || demo || !draftScope || !data) return;
    const captured = owner;
    const timer = setTimeout(() => {
      if (ownerRef.current === captured)
        void draftAccess(draftScope)
          .writeDraft(data.profile.id + '.sourcing', draft)
          .catch(() =>
            setDraftError('Your draft could not be saved. Keep this screen open and retry.'),
          );
    }, 350);
    return () => clearTimeout(timer);
  }, [draft, ready, owner, demo, draftScope]);
  useEffect(() => {
    const look = workspace.looks.find((l) => l.id === params.look);
    if (look && ready && !draft.title)
      setDraft((d) => ({
        ...d,
        title: look.title,
        brief: look.description || `Please find something similar to ${look.title}.`,
      }));
  }, [params.look, workspace.looks, ready]);
  const selected = workspace.requests.find((r) => r.id === params.id);
  const options = workspace.options.filter((o) => o.request_id === selected?.id && o.published);
  const messages = workspace.messages.filter((m) => m.request_id === selected?.id);
  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }
  async function choosePhoto() {
    if (demo) throw new Error('Sign in to upload a private reference.');
    const captured = owner;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    if (picked.canceled || !data || ownerRef.current !== captured) return;
    const asset = await prepareReferencePhoto(picked.assets[0]);
    if (ownerRef.current !== captured) return;
    const bytes = await imageBytes(asset.uri);
    if (ownerRef.current !== captured) return;
    const path = await stylistService.reference(
      data.profile.id,
      bytes,
      asset.mimeType || 'image/jpeg',
    );
    if (ownerRef.current !== captured) return;
    update('referencePath', path);
    setPhoto(asset.uri);
    showFeedback('success', 'Reference saved privately.');
  }
  async function submit() {
    if (!data || !ready || draftError)
      throw new Error('Wait for your draft to load or retry loading it.');
    const captured = owner;
    const amount = Number(draft.budget.replaceAll(',', ''));
    const result = await command('source_submit', {
      id: draft.id,
      title: draft.title.trim(),
      brief: draft.brief.trim(),
      size: draft.size.trim(),
      budget_kobo: Math.round(amount * 100),
      desired_date: draft.date,
      reference_path: draft.referencePath || '',
      reference_url: draft.referenceUrl.trim(),
    });
    if (ownerRef.current !== captured) return;
    setDraft(blank());
    setNewRequest(false);
    router.replace({ pathname: '/sourcing', params: { id: result.id } });
  }
  const stage = Math.max(0, Math.min(2, draft.stage || 0));
  const creating =
    !params.id &&
    (!workspace.requests.length || newRequest || Boolean(params.look) || params.new === 'true');
  const detailView = params.view || 'overview';
  const option = options.find((o) => o.id === params.option);
  const referenceScope = JSON.stringify([owner, params.id, detailView, selected?.reference_path]);
  const liveReference = useRef(referenceScope);
  liveReference.current = referenceScope;
  const [reference, setReference] = useState<{ scope: string; uri: string }>();
  const [viewingReference, setViewingReference] = useState<string>();
  const [referenceFailure, setReferenceFailure] = useState<string>();
  useFocusEffect(useCallback(() => () => setViewingReference(undefined), []));
  async function loadReference() {
    if (!selected?.reference_path) return;
    setReferenceFailure(undefined);
    try {
      const uri = await stylistService.referenceUrl(selected.reference_path);
      if (liveReference.current === referenceScope) setReference({ scope: referenceScope, uri });
    } catch {
      if (liveReference.current === referenceScope) setReferenceFailure(referenceScope);
    }
  }
  function continueRequest() {
    const referenceError = stage !== 1 ? referenceProblem(draft) : '';
    const preferencesError = stage !== 0 ? preferencesProblem(draft) : '';
    if (referenceError || preferencesError) {
      if (stage === 2) update('stage', referenceError ? 0 : 1);
      dismissValidation.current = showFeedback(
        'error',
        referenceError ? 'Check your outfit details' : 'Check size, budget & timing',
        referenceError || preferencesError,
      );
      return;
    }
    dismissValidation.current?.();
    dismissValidation.current = undefined;
    if (stage < 2) {
      update('stage', stage + 1);
      return;
    }
    return action.run(
      submit,
      'Your sourcing request was received.',
      'Sending your sourcing request…',
    );
  }
  const openView = (view: string, option?: string) =>
    selected &&
    router.push({
      pathname: '/sourcing',
      params: { id: selected.id, view, ...(option ? { option } : {}) },
    });
  const optionCard = (o: (typeof options)[number], full = false) => (
    <TaskSection key={o.id}>
      <View
        style={{
          flexDirection: full ? 'column' : 'row',
          gap: 16,
          alignItems: full ? 'stretch' : 'center',
        }}
      >
        <View
          style={{
            width: full ? '100%' : 100,
            height: full ? 320 : 150,
            borderRadius: 20,
            overflow: 'hidden',
            backgroundColor: c.soft,
          }}
        >
          {o.image_url ? (
            <Image
              source={{ uri: o.image_url }}
              style={{ width: '100%', height: '100%' }}
              accessibilityLabel={o.title}
            />
          ) : (
            <StyleLookArt />
          )}
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <Txt variant="caption" muted>
            {o.retailer.toUpperCase()}
          </Txt>
          <Txt variant="section" style={{ fontWeight: '700' }}>
            {o.title}
          </Txt>
          <Txt style={{ fontWeight: '700' }}>{money(o.price_kobo)}</Txt>
          <Txt variant="caption" muted>
            {o.size} · {o.delivery_notes}
          </Txt>
          {!full && (
            <Button secondary title="Review option" onPress={() => openView('option', o.id)} />
          )}
        </View>
      </View>
      {full && (
        <>
          <Notice>
            Price, sizing, stock, delivery and returns are confirmed by the retailer. Selecting an
            option is not a purchase.
          </Notice>
          {selected?.selected_option_id === o.id ? (
            <Status value="Selected" />
          ) : selected?.status === 'options_ready' ? (
            <Button
              title="Choose this option"
              disabled={demo}
              onPress={() =>
                action.run(
                  () =>
                    command('source_select', {
                      sourcing_id: selected.id,
                      id: o.id,
                      revision: selected.revision,
                    }),
                  'Your choice is recorded.',
                  'Saving your choice…',
                )
              }
            />
          ) : null}
          <Button
            secondary
            title="Visit retailer"
            disabled={demo}
            icon="external"
            onPress={async () => {
              const url = retailerUrl(o.retailer_url);
              if (url) await Linking.openURL(url);
            }}
          />
          <Button secondary title="Ask about this option" onPress={() => openView('chat')} />
        </>
      )}
    </TaskSection>
  );
  return (
    <Gate>
      <Page
        editorial={creating}
        refreshing={loading}
        onRefresh={refresh}
        resetKey={`${params.id || 'draft'}:${detailView}:${creating ? stage : 'list'}`}
        footer={
          creating ? (
            <Button
              title={
                stage === 0
                  ? 'Size, budget & timing'
                  : stage === 1
                    ? 'Review sourcing request'
                    : 'Send sourcing request'
              }
              disabled={!ready || Boolean(draftError) || (stage === 2 && demo)}
              onPress={continueRequest}
            />
          ) : undefined
        }
      >
        <OutfitHeader title="" fallback="/" />
        {Boolean(error || action.message || draftError) && (
          <Notice error={Boolean(error || draftError) || action.failed}>
            {error || draftError || stylistErrorMessage({ message: action.message })}
          </Notice>
        )}
        {!!error && <Button title="Retry sourcing" secondary onPress={refresh} />}
        {!!draftError && (
          <Button secondary title="Retry saved draft" onPress={() => setDraftEpoch((e) => e + 1)} />
        )}
        {params.id && !selected && !loading && !error && (
          <EmptyArtwork
            title="This search is unavailable."
            detail="It may have been closed or belong to another account."
            action="View all sourcing requests"
            onPress={() => router.replace('/sourcing')}
          />
        )}
        {selected ? (
          <>
            {detailView === 'chat' ? (
              <>
                <ScreenHeading
                  title="Your style conversation"
                  subtitle="The studio is helping with your ready-made search."
                  eyebrow="FIND IT / MESSAGES"
                />
                {messages.length === 0 && (
                  <Notice>
                    No messages yet. Ask the studio about your shortlist or preferences.
                  </Notice>
                )}
                {messages.map((m) => (
                  <View
                    key={m.id}
                    style={{
                      alignSelf: m.sender_id === data?.profile.id ? 'flex-end' : 'flex-start',
                      maxWidth: '90%',
                      padding: 16,
                      gap: 7,
                      borderRadius: 20,
                      backgroundColor: m.sender_id === data?.profile.id ? c.mint : c.soft,
                      marginVertical: 7,
                    }}
                  >
                    <Txt variant="caption" muted>
                      {m.sender_id === data?.profile.id ? 'YOU' : 'STUDIO TEAM'}
                    </Txt>
                    <Txt>{m.body}</Txt>
                  </View>
                ))}
                {selected.status !== 'closed' ? (
                  <TaskSection>
                    <Field
                      label="Message the sourcing team"
                      value={message}
                      onChangeText={setMessage}
                      multiline
                    />
                    <Button
                      title="Send sourcing message"
                      disabled={demo || !message.trim()}
                      onPress={() =>
                        action.run(async () => {
                          await command('source_message', {
                            sourcing_id: selected.id,
                            body: message.trim(),
                          });
                          setMessage('');
                        }, 'Message sent.')
                      }
                    />
                  </TaskSection>
                ) : (
                  <Notice>This search is closed. Its conversation remains available.</Notice>
                )}
              </>
            ) : detailView === 'options' ? (
              <>
                <ScreenHeading
                  title="Your kind of find"
                  subtitle="Curated by the studio, inspired by your reference."
                  eyebrow="THE SHORTLIST"
                />
                {options.length ? (
                  options.map((o) => optionCard(o))
                ) : (
                  <EmptyArtwork
                    title="Good taste takes a little care."
                    detail="Our studio will publish options here after reviewing retailer listings."
                  />
                )}
                <Button secondary title="Message the studio" onPress={() => openView('chat')} />
              </>
            ) : detailView === 'option' ? (
              <>
                <ScreenHeading
                  title={option?.title || 'Your shortlisted option'}
                  eyebrow="STUDIO SHORTLIST"
                />
                {option ? (
                  optionCard(option, true)
                ) : (
                  <Notice>This option is not available in this search.</Notice>
                )}
              </>
            ) : (
              <>
                <ScreenHeading title={selected.title} eyebrow="STYLE SEARCH" />
                <TaskSection tone={selected.status === 'closed' ? 'soft' : 'mint'}>
                  <Status value={selected.status} />
                  <View style={{ gap: 6 }}>
                    <Txt variant="section">{detailStatus[selected.status].title}</Txt>
                    <Txt muted variant="supporting">
                      {detailStatus[selected.status].detail}
                    </Txt>
                  </View>
                  {selected.status === 'options_ready' || selected.status === 'selected' ? (
                    <Button
                      tone="ink"
                      title="Review sourcing options"
                      onPress={() => openView('options')}
                    />
                  ) : selected.status === 'requested' ? (
                    <Button
                      tone="ink"
                      title="Talk to the studio"
                      icon="message"
                      onPress={() => openView('chat')}
                    />
                  ) : null}
                </TaskSection>

                <TaskSection title="Your brief">
                  <Txt>{selected.brief}</Txt>
                  <View>
                    {[
                      ['Size', selected.size],
                      ['Budget', money(selected.budget_kobo)],
                      [
                        'Needed by',
                        sourcingDate.format(new Date(`${selected.desired_date}T00:00:00Z`)),
                      ],
                    ].map(([label, value]) => (
                      <View
                        key={label}
                        style={{
                          minHeight: 40,
                          flexDirection: 'row',
                          alignItems: 'baseline',
                          gap: 12,
                          borderTopWidth: 1,
                          borderColor: c.line,
                          paddingVertical: 9,
                        }}
                      >
                        <Txt variant="supporting" muted style={{ flex: 1 }}>
                          {label}
                        </Txt>
                        <Txt
                          variant="supporting"
                          style={{ flex: 1, fontWeight: '600', textAlign: 'right' }}
                        >
                          {value}
                        </Txt>
                      </View>
                    ))}
                  </View>
                  {!!selected.reference_path && (
                    <TextLink
                      title="View your reference photo"
                      onPress={() => {
                        setViewingReference(referenceScope);
                        if (reference?.scope !== referenceScope) void loadReference();
                      }}
                    />
                  )}
                </TaskSection>

                {viewingReference === referenceScope && (
                  <PhotoViewer
                    uri={reference?.scope === referenceScope ? reference.uri : undefined}
                    title="Reference photo"
                    label="Your private sourcing reference"
                    onClose={() => setViewingReference(undefined)}
                    unavailable={referenceFailure === referenceScope}
                    onRetry={() => void loadReference()}
                  />
                )}
                {selected.status !== 'options_ready' && selected.status !== 'selected' && (
                  <OutfitRow
                    title="Review sourcing options"
                    description={
                      options.length
                        ? `${options.length} saved ${options.length === 1 ? 'option' : 'options'}`
                        : 'No published options yet'
                    }
                    onPress={() => openView('options')}
                  />
                )}
                {selected.status !== 'requested' && (
                  <OutfitRow
                    title={
                      selected.status === 'closed' ? 'View conversation' : 'Talk to the studio'
                    }
                    description={
                      selected.status === 'closed'
                        ? 'Read past studio messages'
                        : 'Ask a question about your shortlist'
                    }
                    onPress={() => openView('chat')}
                  />
                )}
                {selected.status !== 'closed' && (
                  <Disclosure title="Request settings">
                    <Txt variant="supporting">
                      Closing the search ends new updates and messages. Your brief and shortlist
                      stay available.
                    </Txt>
                    <Button
                      tone="danger"
                      title="Close sourcing request"
                      disabled={demo}
                      onPress={() =>
                        action.run(
                          () =>
                            command('source_close', {
                              sourcing_id: selected.id,
                              revision: selected.revision,
                            }),
                          'Request closed.',
                          'Closing your sourcing request…',
                        )
                      }
                    />
                  </Disclosure>
                )}
              </>
            )}
            <TextLink
              title="View all sourcing requests"
              onPress={() => router.replace('/sourcing')}
            />
          </>
        ) : creating ? (
          <>
            <ScreenHeading
              title={
                stage === 0
                  ? 'Let’s find that look'
                  : stage === 1
                    ? 'Make the search yours'
                    : 'Ready for the studio?'
              }
              subtitle={
                stage === 0
                  ? 'Your reference, our studio’s shortlist.'
                  : stage === 1
                    ? 'A few details help us shortlist the right options.'
                    : 'Take a final look before we start curating.'
              }
              eyebrow={`FIND IT / ${stage + 1} OF 3`}
            />
            <FlowProgress step={stage} labels={['Reference & brief', 'Preferences', 'Review']} />
            {stage === 0 ? (
              <>
                <View style={{ paddingTop: 20 }}>
                  <ArtBanner
                    title={`You’ve got
good taste.`}
                    detail="We’ll take it from here."
                    tone="peach"
                  />
                </View>
                <TaskSection title="The look you have in mind">
                  <Field
                    label="What are we looking for?"
                    value={draft.title}
                    onChangeText={(v) => update('title', v)}
                    placeholder="e.g. A violet midi dress"
                  />
                  <Field
                    label="What do you love about it?"
                    value={draft.brief}
                    onChangeText={(v) => update('brief', v)}
                    multiline
                  />
                  <Field
                    label="Reference link (optional)"
                    value={draft.referenceUrl}
                    onChangeText={(v) => update('referenceUrl', v)}
                    placeholder="https://…"
                    autoCapitalize="none"
                  />
                </TaskSection>
                {photo && (
                  <Image
                    source={{ uri: photo }}
                    accessibilityLabel="Your private sourcing reference"
                    style={{ height: 180, borderRadius: 20 }}
                  />
                )}
                {!!draft.referencePath && !photo && (
                  <Notice>Your private reference is saved with this draft.</Notice>
                )}
                <Button
                  secondary
                  title={
                    draft.referencePath ? 'Choose a different reference' : 'Add a reference photo'
                  }
                  disabled={demo || !ready}
                  onPress={() => action.run(choosePhoto, '')}
                />
                <View style={{ paddingTop: 16 }}>
                  <Notice>
                    Our team curates retailer links. You buy directly from the retailer; no sourcing
                    payment is taken here.
                  </Notice>
                </View>
              </>
            ) : stage === 1 ? (
              <>
                <TaskSection title="Fit & budget">
                  <Field
                    label="Your usual size"
                    value={draft.size}
                    onChangeText={(v) => update('size', v)}
                  />
                  <Field
                    label="Maximum budget (₦)"
                    keyboardType="numeric"
                    value={draft.budget}
                    onChangeText={(v) => update('budget', v)}
                  />
                </TaskSection>
                <TaskSection title="Timing">
                  <DateField
                    label="Needed by"
                    value={draft.date}
                    onChangeText={(v) => update('date', v)}
                  />
                </TaskSection>
                <Button
                  secondary
                  title="Edit reference & brief"
                  onPress={() => update('stage', 0)}
                />
              </>
            ) : (
              <>
                <TaskSection title="Your style brief">
                  <Txt variant="section">{draft.title}</Txt>
                  <Txt>{draft.brief}</Txt>
                  {!!draft.referenceUrl && (
                    <Txt variant="caption" muted>
                      {draft.referenceUrl}
                    </Txt>
                  )}
                  <Button
                    secondary
                    title="Edit reference & brief"
                    onPress={() => update('stage', 0)}
                  />
                </TaskSection>
                <TaskSection title="The details">
                  <Txt>Size · {draft.size}</Txt>
                  <Txt>
                    Budget · {money(Math.round(Number(draft.budget.replaceAll(',', '')) * 100))}
                  </Txt>
                  <Txt>Needed by · {draft.date}</Txt>
                  <Button secondary title="Edit preferences" onPress={() => update('stage', 1)} />
                </TaskSection>
                <Notice>
                  No sourcing payment. Stock, prices, delivery and returns are confirmed with the
                  retailer.
                </Notice>
              </>
            )}
          </>
        ) : (
          <>
            <ScreenHeading
              title="Your style searches"
              subtitle="From “where can I find it?” to a considered shortlist."
              eyebrow="FIND IT"
            />
            <Button title="Start a style search" onPress={() => setNewRequest(true)} />
            <SectionHeading title="With the studio" />
            {workspace.requests.map((r) => (
              <TaskSection key={r.id}>
                <Txt variant="caption" muted>
                  {r.id.slice(0, 8).toUpperCase()}
                </Txt>
                <Txt variant="section">{r.title}</Txt>
                <Status value={r.status} />
                <Txt variant="caption" muted>
                  {r.size} · {money(r.budget_kobo)}
                </Txt>
                <Button
                  secondary
                  title={`Open sourcing request: ${r.title}`}
                  onPress={() => router.push({ pathname: '/sourcing', params: { id: r.id } })}
                />
              </TaskSection>
            ))}
            {workspace.next_requests && (
              <Button
                secondary
                title="Load older style searches"
                disabled={loading}
                onPress={() => loadMore('requests')}
              />
            )}
          </>
        )}
        {demo && <PreviewNote role="customer" />}
      </Page>
    </Gate>
  );
}
