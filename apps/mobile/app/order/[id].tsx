import { ReferenceImage } from '../../src/OutfitUI';
import { CustomerPriceReview, designLabels, ReviewDetails } from '../../src/CustomerPriceReview';
import { CustomerOrderOverview, CustomerOrderSections } from '../../src/CustomerOrderOverview';
import { customerNextAction } from '../../src/outfitFlow';
import { fonts } from '../../src/typography';
import { OutfitPreview } from '../../src/OutfitPreview';
import { previewEnabled } from '../../src/outfitPreviewConfig';
import { openPaymentBrowser } from '../../src/paymentBrowser';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { fullDate, dateSummary } from '../../src/dates';
import { Sheet } from '../../src/Sheet';
import { OrderConversation } from '../../src/OrderConversation';
import { MenuGroup, MenuRow, TextLink } from '../../src/ProfileUI';
import { makerNextStep, makerStage } from '../../src/maker';
import { MakerRow } from '../../src/MakerScreens';
import { draftAccess } from '../../src/drafts';
import React, { createContext, useContext, useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, Switch, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Icon } from '../../src/Icon';
import { useLocalSearchParams, router } from 'expo-router';
import {
  measurements,
  money,
  policy,
  type Specification,
  type MeasurementKey,
} from '@tailormade/core';
import { imageBytes } from '../../src/media';
import { Gate } from '../../src/Gate';
import { service, useApp } from '../../src/state';
import {
  BackButton,
  Button,
  Disclosure,
  Card,
  Choices,
  Eyebrow,
  Field,
  Heading,
  Notice,
  Page,
  Status,
  Txt,
  useAction,
  usePalette,
} from '../../src/ui';
import { SpecificationForm, emptySpec, quoteSpecificationError } from '../../src/SpecificationForm';
const OrderPanels = createContext<{
  active: string;
  setActive: (value: string) => void;
  close: (value: string) => void;
}>({
  active: '',
  setActive: () => {},
  close: () => {},
});
function DetailPanel({
  title,
  maker,
  displayTitle,
  asSheet = false,
  children,
}: {
  title: string;
  maker: boolean;
  displayTitle?: string;
  asSheet?: boolean;
  children: React.ReactNode;
}) {
  const panels = useContext(OrderPanels);
  return maker && !asSheet ? (
    <Disclosure
      title={title}
      expanded={panels.active === title.split(' · ')[0]}
      onExpandedChange={(open) =>
        open ? panels.setActive(title.split(' · ')[0]) : panels.close(title.split(' · ')[0])
      }
    >
      {children}
    </Disclosure>
  ) : (
    <Sheet
      open={panels.active === title.split(' · ')[0]}
      title={displayTitle ?? title}
      onClose={() => panels.close(title.split(' · ')[0])}
    >
      {children}
    </Sheet>
  );
}
function MakerMeasurements({ snapshot }: { snapshot: Record<string, number | undefined> }) {
  const entries = Object.entries(snapshot).filter(
    (entry): entry is [string, number] => entry[1] !== undefined,
  );
  if (!entries.length) return <Txt muted>No measurements were recorded for this job.</Txt>;
  const groups = [
    { key: 'torso', title: 'Body' },
    { key: 'arms', title: 'Arms' },
    { key: 'legs', title: 'Legs' },
    { key: 'other', title: 'Other measurements' },
  ];
  const order = Object.keys(measurements);
  const sorted = [...entries].sort(([a], [b]) => {
    const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
    return rank(a) - rank(b);
  });
  return (
    <>
      {groups.map(({ key, title }) => {
        const rows = sorted.filter(
          ([name]) => (measurements[name as MeasurementKey]?.[2] ?? 'other') === key,
        );
        if (!rows.length) return null;
        return (
          <Card key={key}>
            <Txt accessibilityRole="header" variant="supporting" style={{ fontWeight: '700' }}>
              {title}
            </Txt>
            <View>
              {rows.map(([name, value], index) => (
                <MakerRow
                  key={name}
                  label={measurements[name as MeasurementKey]?.[0] ?? name}
                  value={`${value} cm`}
                  last={index === rows.length - 1}
                />
              ))}
            </View>
          </Card>
        );
      })}
    </>
  );
}

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, demo } = useApp();
  return (
    <OrderDetailBody
      key={`${demo ? 'demo' : (data?.profile.id ?? 'signed-out')}:${data?.role}:${id}`}
    />
  );
}
function OrderDetailBody() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function assertCurrent() {
    if (!mounted.current) throw new Error('This request is no longer open.');
  }
  const [previewOpen, setPreviewOpen] = useState(false);
  const [messageSending, setMessageSending] = useState(false);
  const messageSendingRef = useRef(false);
  const [quoteReview, setQuoteReview] = useState(false);
  const [quoteNeedsRefresh, setQuoteNeedsRefresh] = useState(false);
  const [activePanel, setActivePanel] = useState('');
  const closePanel = (key: string) => setActivePanel((value) => (value === key ? '' : value));
  const { id } = useLocalSearchParams<{ id: string }>(),
    { data, command, refresh, demo, loadOrder, releaseOrder, draftScope } = useApp(),
    action = useAction(),
    messageAction = useAction(),
    c = usePalette(),
    [body, setBody] = useState(''),
    [issue, setIssue] = useState(''),
    [images, setImages] = useState<Record<string, string>>({}),
    [imageFailures, setImageFailures] = useState<Record<string, boolean>>({}),
    [imageAttempt, setImageAttempt] = useState(0),
    [spec, setSpec] = useState<Specification>(emptySpec),
    [fabric, setFabric] = useState(''),
    [making, setMaking] = useState(''),
    [delivery, setDelivery] = useState(''),
    [reason, setReason] = useState(''),
    [makerSheet, setMakerSheet] = useState(''),
    [declineReason, setDeclineReason] = useState(''),
    [rating, setRating] = useState(''),
    [repeat, setRepeat] = useState(''),
    [measurementChange, setMeasurementChange] = useState<string | null>(null);
  const { readDraft, writeDraft, registerDraftFlusher } = draftAccess(draftScope);
  const messageReady = useRef(false);
  const draftKey = !demo && data?.profile.id ? `${data.profile.id}.message.${id}` : null;
  useEffect(() => {
    let active = true;
    messageReady.current = false;
    if (draftKey)
      void readDraft<string>(draftKey).then((value) => {
        if (active) {
          setBody(value ?? '');
          messageReady.current = true;
        }
      });
    return () => {
      active = false;
    };
  }, [draftKey, draftScope]);
  useEffect(() => {
    if (!draftKey || !messageReady.current) return;
    const timer = setTimeout(() => {
      if (draftBodyRef.current === body) void writeDraft(draftKey, body || null).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [body, draftKey, draftScope]);
  useFocusEffect(
    useCallback(() => {
      void loadOrder(id).catch(() => {});
      return () => {
        // A deep link can leave this route mounted beneath the next screen.
        // Sheets live in a shared portal and must close when the order loses focus.
        setActivePanel('');
        setMakerSheet('');
        setPreviewOpen(false);
        releaseOrder(id);
      };
    }, [id, demo]),
  );
  const draftBodyRef = useRef(body);
  draftBodyRef.current = body;
  useEffect(() => {
    if (!draftKey) return;
    return registerDraftFlusher(() => writeDraft(draftKey, draftBodyRef.current || null));
  }, [draftKey, draftScope]);
  const order = data?.orders.find((o) => o.id === id),
    quote = data?.quotes.find((q) => q.id === order?.quote_id),
    maker = data?.role === 'tailor' && order?.tailor_id === data.profile.id,
    customer = order?.customer_id === data?.profile.id && !maker;
  useEffect(() => {
    if (order?.approved_spec) setSpec(order.approved_spec);
    else if (quote) setSpec(quote.spec);
    else setSpec({ ...emptySpec, fit: order?.fit ?? 'regular' });
    setFabric(quote ? String(quote.fabric_kobo / 100) : '');
    setMaking(quote ? String(quote.making_kobo / 100) : '');
    setDelivery(quote ? String(quote.delivery_kobo / 100) : '');
  }, [order?.id, quote?.id, JSON.stringify(order?.approved_spec)]);
  const attachmentPaths = JSON.stringify(
    data?.attachments
      .filter((a) => a.order_id === id)
      .map((a) => a.path)
      .sort() ?? [],
  );
  useEffect(() => {
    setImages({});
    setImageFailures({});
  }, [id]);
  useEffect(() => {
    let current = true;
    const paths: string[] = JSON.parse(attachmentPaths);
    // Publish each URL as it resolves. A slow progress photo must not hold up the reference.
    for (const path of paths) {
      if (images[path] && !imageFailures[path]) continue;
      setImageFailures((previous) => ({ ...previous, [path]: false }));
      void service
        .image(path)
        .then((uri) => {
          if (current) setImages((previous) => ({ ...previous, [path]: uri }));
        })
        .catch(() => {
          if (current) setImageFailures((previous) => ({ ...previous, [path]: true }));
        });
    }
    return () => {
      current = false;
    };
  }, [attachmentPaths, id, imageAttempt]);
  const referenceImage = data?.attachments.find((a) => a.order_id === id && a.kind === 'reference');
  function retryReference() {
    if (!referenceImage) return;
    const { path } = referenceImage;
    setImages((previous) => {
      const latest = { ...previous };
      delete latest[path];
      return latest;
    });
    setImageFailures((previous) => ({ ...previous, [path]: false }));
    setImageAttempt((value) => value + 1);
  }
  const cancelled = maker && order?.status === 'cancelled';
  const workGuide =
    order && ['paid', 'in_production', 'quality_check', 'ready'].includes(order.status)
      ? 'tailor-work'
      : 'tailor-jobs';
  const nextStep = order ? makerNextStep(order, data) : null;
  const openMakerSheet = (value: string) => {
    setQuoteReview(false);
    setMakerSheet(value);
  };
  const perform = (
    name: string,
    payload: Record<string, unknown> = {},
    success = 'Order updated.',
  ) => action.run(() => command(name, { order_id: id, ...payload }), success);
  async function upload(kind: 'reference' | 'progress' | 'issue') {
    if (demo) throw new Error('Sample preview cannot upload photos.');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted)
      throw new Error('Photo permission denied. Enable access in settings to attach an image.');
    assertCurrent();
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    assertCurrent();
    if (result.canceled) return;
    const image = result.assets[0];
    const bytes = await imageBytes(image.uri);
    assertCurrent();
    await service.upload(id, bytes, image.mimeType ?? 'image/jpeg', kind);
    assertCurrent();
    await refresh();
  }
  return (
    <Gate>
      <OrderPanels.Provider
        value={{ active: activePanel, setActive: setActivePanel, close: closePanel }}
      >
        <Page onRefresh={maker && !demo ? refresh : undefined}>
          {!order ? (
            <Notice error>Order unavailable. You may no longer have access.</Notice>
          ) : (
            <>
              {customer ? (
                <CustomerOrderOverview
                  order={order}
                  reference={!demo && referenceImage ? images[referenceImage.path] : undefined}
                  hasReference={Boolean(!demo && referenceImage)}
                  referenceFailed={Boolean(referenceImage && imageFailures[referenceImage.path])}
                  onRetryReference={retryReference}
                  publishedQuote={quote?.status === 'published'}
                  pendingChange={Boolean(
                    data?.changes.some(
                      (change) => change.order_id === id && change.status === 'pending',
                    ),
                  )}
                  hasIssue={Boolean(
                    data?.issues.some((issue) => issue.order_id === id && !issue.resolution),
                  )}
                  onPanel={setActivePanel}
                />
              ) : (
                <>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 12,
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <BackButton
                      label="Back to jobs"
                      showLabel
                      onPress={() =>
                        router.canGoBack() ? router.back() : router.replace('/orders')
                      }
                    />
                    <TextLink
                      title="Help"
                      onPress={() => router.push(`/help?guide=${workGuide}`)}
                    />
                  </View>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 14,
                      alignItems: 'center',
                      marginVertical: 4,
                    }}
                  >
                    {!demo && referenceImage ? (
                      <ReferenceImage
                        uri={images[referenceImage.path]}
                        label="Private job reference photo"
                        compact
                        width={76}
                        height={76}
                        unavailable={Boolean(imageFailures[referenceImage.path])}
                        onRetry={retryReference}
                      />
                    ) : (
                      <View
                        style={{
                          width: 76,
                          height: 76,
                          borderRadius: 14,
                          backgroundColor: c.soft,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon name="garment" color={c.ink} size={26} />
                      </View>
                    )}
                    <View style={{ flex: 1, gap: 6 }}>
                      <Txt variant="caption" muted>
                        TM / {order.id.slice(-6).toUpperCase()}
                      </Txt>
                      <Txt
                        accessibilityRole="header"
                        variant="section"
                        style={{ fontFamily: fonts.brand }}
                      >
                        {order.title}
                      </Txt>
                      <Status value={maker ? makerStage(order, data) : order.status} />
                      <Txt muted variant="caption">
                        {order.garment.replaceAll('_', ' ')} · {order.fit} fit
                      </Txt>
                    </View>
                  </View>
                  {previewEnabled && order.outfit_preview && (
                    <>
                      <Button
                        secondary
                        title="Preview on my body"
                        onPress={() => setPreviewOpen(true)}
                      />
                      <Sheet
                        open={previewOpen}
                        title="Saved outfit preview"
                        onClose={() => setPreviewOpen(false)}
                      >
                        <Txt muted variant="caption">
                          Saved with the original request. Later measurement or quote changes may
                          differ.
                        </Txt>
                        <OutfitPreview value={order.outfit_preview} />
                      </Sheet>
                    </>
                  )}
                </>
              )}
              {customer && (
                <CustomerOrderSections
                  order={order}
                  unread={Boolean(
                    data?.notifications.some(
                      (n) => n.order_id === id && !n.read_at && /message/i.test(n.body),
                    ),
                  )}
                  onPreview={
                    !demo && order.request_finalized_at && order.request_reference_id
                      ? () => router.push(`/order/${order.id}/picture`)
                      : undefined
                  }
                  active={activePanel}
                  onPanel={setActivePanel}
                  onClose={closePanel}
                  hasQuote={Boolean(quote)}
                  hasChanges={Boolean(data?.changes.some((change) => change.order_id === id))}
                  events={data?.events.filter((e) => e.order_id === id) ?? []}
                />
              )}
              {maker && nextStep && (
                <View style={{ gap: 12 }}>
                  <Card>
                    <Txt
                      accessibilityRole="header"
                      variant="section"
                      style={{ fontFamily: fonts.brand }}
                    >
                      {nextStep.title}
                    </Txt>
                    <Txt variant="supporting" muted>
                      {nextStep.detail}
                    </Txt>
                    <View>
                      <MakerRow label="Customer budget" value={money(order.budget_kobo)} />
                      <MakerRow
                        last
                        label="Requested date"
                        value={dateSummary(order.desired_date)}
                      />
                    </View>
                    {!cancelled && (
                      <Button
                        title={nextStep.target === 'accept' ? 'Accept this job' : nextStep.action}
                        onPress={() => {
                          if (nextStep.target === 'progress')
                            void action.run(() => upload('progress'), 'Progress photo uploaded.');
                          else if (nextStep.target === 'refresh')
                            void action.run(refresh, 'Job status checked.');
                          else if (nextStep.target === 'support') router.push('/maker/support');
                          else if (nextStep.target === 'money')
                            router.push({
                              pathname: '/maker/[section]',
                              params: { section: 'payment', id: order.id },
                            });
                          else if (nextStep.target === 'details') setActivePanel('Design brief');
                          else openMakerSheet(nextStep.target);
                        }}
                      />
                    )}
                    {order.status === 'assigned' && (
                      <Button
                        secondary
                        title="I cannot take this job"
                        onPress={() => openMakerSheet('decline')}
                      />
                    )}
                    {order.status === 'in_production' && (
                      <Button
                        secondary
                        title="Ready for inspection"
                        onPress={() => openMakerSheet('finish')}
                      />
                    )}
                  </Card>
                  {quote &&
                    [
                      'paid',
                      'in_production',
                      'quality_check',
                      'ready',
                      'dispatched',
                      'delivered',
                    ].includes(order.status) && (
                      <Button
                        secondary
                        title="Money for this job"
                        onPress={() =>
                          router.push({
                            pathname: '/maker/[section]',
                            params: { section: 'payment', id: order.id },
                          })
                        }
                      />
                    )}
                </View>
              )}
              {maker && order.status === 'quality_check' && (
                <Card>
                  <Txt variant="supporting" style={{ fontWeight: '600' }}>
                    Inspection pending
                  </Txt>
                  <Txt variant="caption" muted>
                    Inspector:{' '}
                    {data?.maker_inspector || 'Operator must name an inspector before assessment.'}
                  </Txt>
                  <Button
                    secondary
                    title="View inspection checklist"
                    onPress={() => setMakerSheet('inspection')}
                  />
                </Card>
              )}
              {maker && order.approved_spec && (
                <View
                  style={{
                    padding: 15,
                    borderWidth: 1,
                    borderColor: c.line,
                    borderRadius: 15,
                    backgroundColor: c.surface,
                  }}
                >
                  <Txt muted variant="caption" style={{ letterSpacing: 1.6 }}>
                    ESTIMATED DELIVERY
                  </Txt>
                  <Txt variant="section" style={{ fontWeight: '500', marginTop: 8 }}>
                    {fullDate(order.approved_spec.delivery_start)} –{' '}
                    {fullDate(order.approved_spec.delivery_end)}
                  </Txt>
                  <Txt muted variant="caption" style={{ marginTop: 5 }}>
                    We'll confirm before dispatch.
                  </Txt>
                </View>
              )}
              {maker && (
                <Sheet
                  open={!!makerSheet && makerSheet !== 'quote'}
                  title={
                    makerSheet === 'inspection'
                      ? 'Inspection checklist'
                      : makerSheet === 'accept'
                        ? 'Accept this job?'
                        : makerSheet === 'decline'
                          ? 'Cannot take this job?'
                          : makerSheet === 'start'
                            ? 'Start making?'
                            : 'Send for inspection?'
                  }
                  onClose={() => setMakerSheet('')}
                >
                  <Txt variant="supporting" muted>
                    {makerSheet === 'inspection'
                      ? 'Read what the inspector checks. This checklist does not send the outfit or record a result.'
                      : makerSheet === 'accept'
                        ? 'Accept to prepare a price. This does not let you start making. Wait for approved details and verified payment.'
                        : makerSheet === 'decline'
                          ? 'Explain why you cannot take this job. Studio will review it.'
                          : makerSheet === 'start'
                            ? 'Make only the approved outfit, using its saved measurements. Ask before changing the design, price or date.'
                            : 'Check the measurements, finishing and approved details first. Sending for inspection does not mean it passed. Only the inspector can record a result.'}
                  </Txt>
                  {makerSheet === 'decline' && (
                    <Field
                      label="Reason for declining"
                      value={declineReason}
                      onChangeText={setDeclineReason}
                      multiline
                    />
                  )}
                  {Boolean(action.message) && (
                    <Notice error={action.failed} tone="success">
                      {action.message}
                    </Notice>
                  )}
                  {makerSheet === 'inspection' ? (
                    <>
                      <Txt variant="supporting">
                        Measurements & agreed ease · Finishing & fastenings · Approved fabric,
                        colour and details.
                      </Txt>
                      <Txt variant="caption" muted>
                        Only the named inspector can record a pass or request corrections.
                      </Txt>
                      <Button title="Keep reviewing" onPress={() => setMakerSheet('')} />
                    </>
                  ) : (
                    <>
                      <Button
                        title={
                          makerSheet === 'accept'
                            ? 'Accept job'
                            : makerSheet === 'decline'
                              ? 'Confirm decline'
                              : makerSheet === 'start'
                                ? 'Start making'
                                : 'Send for inspection'
                        }
                        onPress={() =>
                          action.run(async () => {
                            await command(
                              makerSheet === 'accept'
                                ? 'accept'
                                : makerSheet === 'decline'
                                  ? 'decline'
                                  : makerSheet === 'start'
                                    ? 'start'
                                    : 'finish',
                              { order_id: id, reason: declineReason },
                            );
                            setMakerSheet('');
                            if (makerSheet === 'decline') router.replace('/orders');
                          }, 'Order updated.')
                        }
                      />
                    </>
                  )}
                </Sheet>
              )}
              {maker && (
                <View style={{ gap: 8 }}>
                  <Txt accessibilityRole="header" variant="section" style={{ fontWeight: '700' }}>
                    Job details
                  </Txt>
                  <MenuGroup compact>
                    <MenuRow
                      compact
                      title="Design brief"
                      icon="garment"
                      onPress={() => setActivePanel('Design brief')}
                    />
                    <MenuRow
                      compact
                      title="Reference & progress photos"
                      icon="image"
                      onPress={() => setActivePanel('Reference & progress photos')}
                    />
                    <MenuRow
                      compact
                      title="Relevant measurements"
                      icon="fit"
                      onPress={() => setActivePanel('Relevant measurements')}
                    />
                    <MenuRow
                      compact
                      title="Schedule & order history"
                      icon="clock"
                      onPress={() => setActivePanel('Schedule & order history')}
                    />
                    <MenuRow
                      compact
                      title={`Messages${data?.notifications.some((n) => n.order_id === id && !n.read_at && /message/i.test(n.body)) ? ' · Unread' : ''}`}
                      icon="message"
                      onPress={() => setActivePanel('Messages')}
                    />
                    <MenuRow
                      compact
                      last
                      title="Ask Studio a question"
                      icon="help"
                      onPress={() => router.push('/maker/support')}
                    />
                  </MenuGroup>
                </View>
              )}
              {maker && (
                <DetailPanel title="Schedule & order history" maker asSheet>
                  <Txt variant="caption">Requested date: {dateSummary(order.desired_date)}</Txt>
                  {data?.events
                    .filter((e) => e.order_id === order.id)
                    .map((e) => (
                      <View key={e.id}>
                        <Txt variant="caption">
                          {e.kind.replaceAll('_', ' ')} · {new Date(e.created_at).toLocaleString()}
                        </Txt>
                        {e.kind === 'inspect' && (
                          <Txt variant="caption" muted>
                            {e.detail.passed ? 'Passed' : 'Correction required'} ·{' '}
                            {String(e.detail.notes || '')}
                          </Txt>
                        )}
                      </View>
                    ))}
                  {!data?.events.some((e) => e.order_id === order.id) && (
                    <Txt variant="caption" muted>
                      No milestones have been recorded for this job.
                    </Txt>
                  )}
                </DetailPanel>
              )}
              <View style={{ gap: 12, marginTop: maker ? 0 : 16 }}>
                {!maker && <Button secondary title="Refresh order" onPress={refresh} />}
                {demo && (
                  <Notice>Fictional sample order. Payments and changes are disabled.</Notice>
                )}
                {Boolean(action.message) && (
                  <Notice error={action.failed} tone="success">
                    {action.message}
                  </Notice>
                )}
                <DetailPanel title="Design brief" maker={!!maker} asSheet>
                  <Eyebrow>THE BRIEF</Eyebrow>
                  <Txt>
                    {order.garment.replaceAll('_', ' ')} · {order.fit} fit
                  </Txt>
                  <Txt variant="supporting">{order.brief}</Txt>
                  <Txt variant="supporting">{order.preferences}</Txt>
                  {maker && (
                    <Txt muted variant="supporting">
                      Budget {money(order.budget_kobo)} · preferred{' '}
                      {dateSummary(order.desired_date)}
                    </Txt>
                  )}
                </DetailPanel>
                {customer && (
                  <DetailPanel title="Delivery & budget" maker={false}>
                    <Txt>Budget {money(order.budget_kobo)}</Txt>
                    <Txt>Preferred date {dateSummary(order.desired_date)}</Txt>
                    <Txt>{order.address}</Txt>
                  </DetailPanel>
                )}
                <DetailPanel title="Reference & progress photos" maker={!!maker} asSheet>
                  <Eyebrow>REFERENCE & PROGRESS</Eyebrow>
                  {Object.entries(images).map(([path, url]) => (
                    <Image
                      accessibilityLabel="Private order reference or progress photo"
                      key={path}
                      source={{ uri: url }}
                      style={{ width: '100%', height: 230, borderRadius: 12 }}
                      resizeMode="contain"
                    />
                  ))}
                  {!Object.keys(images).length && (
                    <Txt muted variant="supporting">
                      No photos available. Private image links expire; refresh to renew.
                    </Txt>
                  )}
                  {customer && ['requested', 'assigned', 'quoted'].includes(order.status) && (
                    <Button
                      secondary
                      title="Add reference photo"
                      onPress={() => action.run(() => upload('reference'), 'Reference uploaded.')}
                    />
                  )}
                  {maker && (
                    <Button
                      secondary
                      title="Add progress photo"
                      onPress={() =>
                        action.run(() => upload('progress'), 'Progress photo uploaded.')
                      }
                    />
                  )}
                </DetailPanel>
                <DetailPanel title="Relevant measurements" maker={!!maker} asSheet>
                  <Txt variant="caption">
                    Gender: {order.customer_context?.gender?.replaceAll('_', ' ') ?? 'Not recorded'}{' '}
                    · Body guide: {order.customer_context?.body_form ?? 'Not recorded'}
                  </Txt>
                  {maker ? (
                    <Txt muted variant="supporting">
                      Body measurements saved with this job. Agree garment allowances separately.
                    </Txt>
                  ) : (
                    <>
                      <Eyebrow>ORDER MEASUREMENT SNAPSHOT · CM</Eyebrow>
                      <Txt muted variant="supporting">
                        These are the body measurements attached to this request. Profile edits do
                        not change them. Garment allowances are agreed separately.
                      </Txt>
                    </>
                  )}
                  {customer &&
                    ['requested', 'assigned', 'quoted', 'awaiting_payment'].includes(
                      order.status,
                    ) && (
                      <View style={{ gap: 14 }}>
                        <Notice>
                          Changing these measurements removes the current price and agreement.
                          Studio will review the request and prepare a new price.
                        </Notice>
                        <ReviewDetails title="Check my latest saved measurements">
                          {Object.entries(data?.measurement?.values_cm ?? {}).map(
                            ([key, value]) => (
                              <Txt key={key}>
                                {measurements[key as MeasurementKey]?.[0] ?? key}: {value} cm
                              </Txt>
                            ),
                          )}
                          {!data?.measurement && <Txt>Save your measurements first.</Txt>}
                        </ReviewDetails>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                          <Switch
                            accessibilityLabel="Confirm replacement with my latest saved measurements"
                            value={Boolean(
                              data?.measurement &&
                              measurementChange === `${id}:${data.measurement.id}`,
                            )}
                            onValueChange={(yes) =>
                              setMeasurementChange(
                                yes && data?.measurement ? `${id}:${data.measurement.id}` : null,
                              )
                            }
                          />
                          <View style={{ flex: 1 }}>
                            <Txt>
                              I checked my latest measurements and want a new price using them.
                            </Txt>
                          </View>
                        </View>
                        {Boolean(action.message) && (
                          <Notice error={action.failed}>{action.message}</Notice>
                        )}
                        <Button
                          secondary
                          disabled={
                            !data?.measurement ||
                            measurementChange !== `${id}:${data.measurement.id}`
                          }
                          title="Replace with my latest saved measurements"
                          onPress={() =>
                            perform(
                              'revise_measurements',
                              { confirmed: true, measurement_version_id: data?.measurement?.id },
                              'Measurements replaced. A fresh review and price are required.',
                            )
                          }
                        />
                      </View>
                    )}
                  {maker ? (
                    <MakerMeasurements snapshot={order.measurement_snapshot ?? {}} />
                  ) : (
                    Object.entries(order.measurement_snapshot ?? {}).map(([key, value]) => (
                      <View
                        key={key}
                        style={{ flexDirection: 'row', justifyContent: 'space-between' }}
                      >
                        <Txt variant="supporting">
                          {measurements[key as MeasurementKey]?.[0] ?? key}
                        </Txt>
                        <Txt variant="supporting">{value} cm</Txt>
                      </View>
                    ))
                  )}
                </DetailPanel>
                {quote && (
                  <DetailPanel
                    title="Specification & quote"
                    displayTitle="Design and price"
                    maker={!!maker}
                  >
                    {customer ? (
                      <CustomerPriceReview
                        key={`${data?.profile.id}:${order.id}:${quote.id}:${quote.status}:${order.revision ?? 0}`}
                        order={order}
                        quote={quote}
                        demo={demo}
                        onApprove={() =>
                          command('approve_quote', {
                            order_id: id,
                            quote_id: quote.id,
                            policy_accepted: true,
                            measurements_confirmed: true,
                          })
                        }
                        onPay={async () => {
                          const url = await service.checkout(id);
                          assertCurrent();
                          if (Platform.OS === 'web') await Linking.openURL(url);
                          else await openPaymentBrowser(url);
                          assertCurrent();
                          await refresh();
                        }}
                        onHelp={() => setActivePanel('Messages')}
                        onGuide={() => {
                          setActivePanel('');
                          router.push('/help?guide=customer-price');
                        }}
                        onPreview={
                          order.request_finalized_at && order.request_reference_id && !demo
                            ? () => {
                                setActivePanel('');
                                router.push(`/order/${order.id}/picture`);
                              }
                            : undefined
                        }
                      />
                    ) : (
                      <>
                        <Eyebrow>QUOTE · VERSION {quote.version}</Eyebrow>
                        {Object.entries(order.approved_spec ?? quote.spec).map(([key, value]) => (
                          <View key={key}>
                            <Txt variant="caption" muted>
                              {key.replaceAll('_', ' ').toUpperCase()}
                            </Txt>
                            <Txt variant="body">
                              {['production_date', 'delivery_start', 'delivery_end'].includes(key)
                                ? dateSummary(
                                    String(value),
                                    key === 'production_date' && order.status === 'in_production',
                                  )
                                : value}
                            </Txt>
                          </View>
                        ))}
                        {[
                          ['Fabric', quote.fabric_kobo],
                          ['Making', quote.making_kobo],
                          ['Service', quote.service_kobo],
                          ['Delivery', quote.delivery_kobo],
                          ['Total', quote.total_kobo],
                        ]
                          .filter(
                            ([label, value]) =>
                              typeof value === 'number' &&
                              (!maker || !['Service', 'Total'].includes(String(label))),
                          )
                          .map(([label, value]) => (
                            <View
                              key={label}
                              style={{ flexDirection: 'row', justifyContent: 'space-between' }}
                            >
                              <Txt>{label}</Txt>
                              <Txt>{money(Number(value))}</Txt>
                            </View>
                          ))}
                      </>
                    )}
                  </DetailPanel>
                )}
                {maker && (
                  <Sheet
                    open={makerSheet === 'quote'}
                    title={quoteReview ? 'Check before sending' : 'Prepare a price'}
                    onClose={() => setMakerSheet('')}
                  >
                    <View
                      style={{ backgroundColor: '#E8EDDF', borderRadius: 13, padding: 16, gap: 8 }}
                    >
                      <Txt variant="caption" muted>
                        YOUR PROPOSED SUBTOTAL
                      </Txt>
                      <Txt variant="hero" style={{ fontWeight: '600' }}>
                        {money(
                          [fabric, making, delivery].reduce(
                            (sum, value) =>
                              sum +
                              (Number.isFinite(Number(value))
                                ? Math.round(Number(value) * 100)
                                : 0),
                            0,
                          ),
                        )}
                      </Txt>
                      <Txt variant="caption" muted>
                        Materials, making and delivery. Studio reviews before publication.
                      </Txt>
                    </View>
                    {quoteReview ? (
                      <>
                        <MakerRow
                          label="Materials"
                          value={money(Math.round(Number(fabric) * 100))}
                        />
                        <MakerRow label="Making" value={money(Math.round(Number(making) * 100))} />
                        <MakerRow
                          label="Delivery estimate"
                          value={money(Math.round(Number(delivery) * 100))}
                        />
                        <MakerRow
                          label="Your subtotal"
                          value={money(
                            [fabric, making, delivery].reduce(
                              (sum, value) => sum + Math.round(Number(value) * 100),
                              0,
                            ),
                          )}
                        />
                        <Txt variant="supporting">Included work and dates</Txt>
                        {Object.entries(spec).map(([key, value]) => (
                          <Txt key={key} variant="caption">
                            {key.replaceAll('_', ' ')}: {String(value)}
                          </Txt>
                        ))}
                        <Notice>
                          This is a price proposal to Studio, not a final customer price. Materials
                          money is not pay for making.
                        </Notice>
                        <Button
                          secondary
                          title="Keep editing"
                          onPress={() => setQuoteReview(false)}
                        />
                      </>
                    ) : (
                      <>
                        <SpecificationForm value={spec} onChange={setSpec} />
                        <Field
                          label="Fabric cost (₦)"
                          value={fabric}
                          onChangeText={setFabric}
                          keyboardType="decimal-pad"
                        />
                        <Field
                          label="Making cost (₦)"
                          value={making}
                          onChangeText={setMaking}
                          keyboardType="decimal-pad"
                        />
                        <Field
                          label="Delivery estimate (₦)"
                          value={delivery}
                          onChangeText={setDelivery}
                          keyboardType="decimal-pad"
                        />
                        <Txt muted variant="supporting">
                          Studio checks the price before the customer sees it. You will review your
                          proposal before sending.
                        </Txt>
                        <Button
                          title="Check my price"
                          disabled={quoteNeedsRefresh}
                          onPress={() => {
                            void action.run(async () => {
                              const error = quoteSpecificationError(spec);
                              if (error) throw new Error(error);
                              if (
                                [fabric, making, delivery].some(
                                  (value) =>
                                    !value.trim() ||
                                    !Number.isFinite(Number(value)) ||
                                    Number(value) < 0,
                                )
                              )
                                throw new Error(
                                  'Enter a valid amount for materials, making and delivery. Use 0 if there is no cost.',
                                );
                              if (Math.round(Number(making) * 100) <= 0)
                                throw new Error('Enter a making cost greater than ₦0.');
                              setQuoteReview(true);
                            });
                          }}
                        />
                      </>
                    )}
                    {quoteReview && (
                      <Button
                        title="Send price to Studio"
                        disabled={quoteNeedsRefresh}
                        onPress={() =>
                          action.run(
                            async () => {
                              try {
                                await command('quote', {
                                  order_id: id,
                                  spec,
                                  fabric_kobo: Math.round(Number(fabric) * 100),
                                  making_kobo: Math.round(Number(making) * 100),
                                  delivery_kobo: Math.round(Number(delivery) * 100),
                                });
                              } catch (error) {
                                if (
                                  error &&
                                  typeof error === 'object' &&
                                  'message' in error &&
                                  String(error.message).startsWith('Order changed.')
                                ) {
                                  setQuoteNeedsRefresh(true);
                                }
                                throw error;
                              }
                              setMakerSheet('');
                            },
                            'Price sent to Studio for review. Do not start making yet.',
                            'Sending your price to Studio…',
                          )
                        }
                      />
                    )}
                    {Boolean(action.message) && (
                      <Notice error={action.failed} tone="success">
                        {action.message}
                      </Notice>
                    )}
                    {quoteNeedsRefresh && (
                      <Button
                        secondary
                        title="Refresh job and review price"
                        onPress={() =>
                          void action.run(async () => {
                            await loadOrder(id);
                            assertCurrent();
                            setQuoteReview(false);
                            setQuoteNeedsRefresh(false);
                          }, 'Job updated. Check your price again.')
                        }
                      />
                    )}
                  </Sheet>
                )}
                {maker &&
                  ['paid', 'in_production', 'quality_check', 'ready'].includes(order.status) && (
                    <DetailPanel title="A change is needed" maker>
                      <Eyebrow>ASK BEFORE CHANGING THE JOB</Eyebrow>
                      <Txt muted variant="supporting">
                        No price changes here. Changes to the agreed design or dates need customer
                        acceptance.
                      </Txt>
                      <SpecificationForm value={spec} onChange={setSpec} />
                      <Field
                        label="Why is this change needed?"
                        value={reason}
                        onChangeText={setReason}
                      />
                      <Button
                        secondary
                        title="Request customer approval"
                        onPress={() => perform('change', { spec, reason })}
                      />
                    </DetailPanel>
                  )}
                {Boolean(data?.changes.some((change) => change.order_id === id)) && (
                  <DetailPanel title="Proposed changes" maker={!!maker}>
                    {data?.changes
                      .filter((c) => c.order_id === id)
                      .map((change) => (
                        <Card key={change.id}>
                          <Eyebrow>CHANGE · {change.status}</Eyebrow>
                          <Txt>{change.reason}</Txt>
                          {Object.entries(change.spec).map(([key, value]) => (
                            <Txt key={key} variant="supporting">
                              {designLabels[key] ?? key.replaceAll('_', ' ')}:{' '}
                              {['production_date', 'delivery_start', 'delivery_end'].includes(key)
                                ? dateSummary(String(value))
                                : value}
                            </Txt>
                          ))}
                          {customer && change.status === 'pending' && (
                            <>
                              <Button
                                title="Accept change"
                                onPress={() =>
                                  perform('respond_change', { change_id: change.id, accept: true })
                                }
                              />
                              <Button
                                secondary
                                title="Reject change"
                                onPress={() =>
                                  perform('respond_change', { change_id: change.id, accept: false })
                                }
                              />
                            </>
                          )}
                        </Card>
                      ))}
                  </DetailPanel>
                )}
                {(Boolean(order.tracking) || (customer && order.status === 'dispatched')) && (
                  <DetailPanel title="Delivery" maker={!!maker}>
                    <Eyebrow>DELIVERY</Eyebrow>
                    <Txt>{order.tracking || 'Ask Studio for delivery details.'}</Txt>
                    <Txt>
                      Only confirm after you have received the outfit. You can still report a
                      problem after delivery.
                    </Txt>
                    {Boolean(action.message) && (
                      <Notice error={action.failed}>{action.message}</Notice>
                    )}
                    {customer && order.status === 'dispatched' && (
                      <Button
                        title="I have received my outfit"
                        onPress={() =>
                          perform(
                            'delivered',
                            {},
                            'Delivery confirmed. You can share feedback or ask for help.',
                          )
                        }
                      />
                    )}
                  </DetailPanel>
                )}
                {maker && (
                  <TextLink
                    title="Refresh order"
                    onPress={() => void action.run(refresh, 'Job updated.')}
                  />
                )}
                <OrderConversation
                  open={activePanel === 'Messages'}
                  onClose={() => closePanel('Messages')}
                  orderId={id}
                  orderTitle={order.title}
                  viewerId={data!.profile.id}
                  customerId={order.customer_id}
                  tailorId={order.tailor_id ?? null}
                  maker={!!maker}
                  messages={data?.messages ?? []}
                  unread={Boolean(
                    data?.notifications.some(
                      (n) => n.order_id === id && !n.read_at && /message/i.test(n.body),
                    ),
                  )}
                  body={body}
                  onChangeBody={setBody}
                  error={messageAction.failed ? messageAction.message : undefined}
                  preview={demo}
                  sending={messageSending}
                  onSend={async () => {
                    if (messageSendingRef.current) return;
                    messageSendingRef.current = true;
                    setMessageSending(true);
                    try {
                      await messageAction.run(async () => {
                        const sentBody = body;
                        await command('message', { order_id: id, body: sentBody });
                        assertCurrent();
                        if (draftBodyRef.current === sentBody) {
                          draftBodyRef.current = '';
                          setBody('');
                          if (draftKey) await writeDraft(draftKey, null);
                        }
                      }, 'Message sent.');
                    } finally {
                      messageSendingRef.current = false;
                      if (mounted.current) setMessageSending(false);
                    }
                  }}
                />
                {customer && (
                  <DetailPanel title="Help & feedback" maker={false}>
                    {Boolean(action.message) && (
                      <Notice error={action.failed}>{action.message}</Notice>
                    )}
                    <Eyebrow>GET HELP WITH THIS OUTFIT</Eyebrow>
                    <Txt>
                      Studio is the team that checks work and prices. Tell us what went wrong. Your
                      message and any attached photo are shared with authorised people working on
                      this order.
                    </Txt>
                    <Txt muted variant="supporting">
                      Report fit or workmanship concerns within seven days where possible. Your
                      statutory rights remain unaffected.
                    </Txt>
                    <Field
                      label="Describe the problem"
                      value={issue}
                      onChangeText={setIssue}
                      multiline
                    />
                    <Button
                      secondary
                      title="Attach an issue photo"
                      onPress={() => action.run(() => upload('issue'), 'Issue photo attached.')}
                    />
                    <Button
                      secondary
                      title="Send problem to Studio"
                      disabled={!issue.trim()}
                      onPress={() => perform('issue', { body: issue }, 'Issue sent to support.')}
                    />
                    {data?.issues
                      .filter((i) => i.order_id === id)
                      .map((i) => (
                        <View key={i.id}>
                          <Txt variant="supporting">{i.body}</Txt>
                          <Txt muted variant="supporting">
                            {i.resolution ?? 'Awaiting support review'}
                          </Txt>
                        </View>
                      ))}
                  </DetailPanel>
                )}
                {customer &&
                  ![
                    'dispatched',
                    'delivered',
                    'cancelled',
                    'refunded',
                    'refund_pending',
                    'cancel_requested',
                  ].includes(order.status) && (
                    <DetailPanel title="Cancel request" maker={false}>
                      <Heading>Do you want to cancel this request?</Heading>
                      <Txt>{policy.cancellation}</Txt>
                      <Txt>
                        If you have paid, Studio must check the work and any refund. This button
                        does not confirm a refund.
                      </Txt>
                      {Boolean(action.message) && (
                        <Notice error={action.failed}>{action.message}</Notice>
                      )}
                      <Button
                        title="Keep my request"
                        onPress={() => closePanel('Cancel request')}
                      />
                      <Button
                        secondary
                        title="Request cancellation"
                        onPress={() =>
                          perform(
                            'cancel',
                            {},
                            'Cancellation recorded. Paid orders require operator refund review.',
                          )
                        }
                      />
                    </DetailPanel>
                  )}
                {customer && order.delivered_at && (
                  <DetailPanel title="Share feedback" maker={false}>
                    {Boolean(action.message) && (
                      <Notice error={action.failed}>{action.message}</Notice>
                    )}
                    <Eyebrow>HOW DID WE DO?</Eyebrow>
                    <Choices
                      label="How happy are you with the outfit?"
                      value={rating}
                      options={['1 · Not happy', '2', '3 · Okay', '4', '5 · Very happy']}
                      onChange={setRating}
                    />
                    <Choices
                      label="Would you order again?"
                      value={repeat}
                      options={['Yes', 'No']}
                      onChange={setRepeat}
                    />
                    <Button
                      secondary
                      title="Send feedback"
                      disabled={!rating || !repeat}
                      onPress={() =>
                        perform(
                          'feedback',
                          { rating: Number(rating[0]), repeat: repeat === 'Yes' },
                          'Thank you for your feedback.',
                        )
                      }
                    />
                  </DetailPanel>
                )}
              </View>
            </>
          )}
        </Page>
      </OrderPanels.Provider>
    </Gate>
  );
}
