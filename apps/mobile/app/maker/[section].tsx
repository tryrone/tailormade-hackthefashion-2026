import { Icon } from '../../src/Icon';
import { TaskGuide } from '../../src/TaskGuide';
import { SignOutRow } from '../../src/SignOutRow';
import { TaskSection } from '../../src/DesignSystem';
import { DateField } from '../../src/DateField';
import React, { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { money } from '@tailormade/core';
import { Gate } from '../../src/Gate';
import { useApp } from '../../src/state';
import { useAccountActions } from '../../src/accountActions';
import { MenuGroup, MenuRow, ProfileHeader, TextLink } from '../../src/ProfileUI';
import { MakerRow, MakerStat } from '../../src/MakerScreens';
import { makerTotals } from '../../src/maker';
import { Sheet } from '../../src/Sheet';
import {
  Button,
  Card,
  Field,
  Heading,
  Notice,
  Page,
  PreviewNote,
  Txt,
  useAction,
  light as c,
} from '../../src/ui';
const titles: Record<string, string> = {
  studio: 'Studio details',
  categories: 'Approved categories',
  availability: 'Availability & capacity',
  payout: 'Payout details',
  notifications: 'Notifications',
  support: 'Ask Studio',
  payments: 'Payment history',
  payment: 'Money for this job',
  'earnings-help': 'Understand my money',
  account: 'Your account',
};
export default function MakerSection() {
  const { section, id } = useLocalSearchParams<{ section: string; id?: string }>(),
    { data, command, demo } = useApp(),
    action = useAction(),
    accounts = useAccountActions();
  const settings = data?.maker_settings?.find((s) => s.user_id === data.profile.id);
  const [name, setName] = useState(''),
    [area, setArea] = useState(''),
    [phone, setPhone] = useState(''),
    [body, setBody] = useState(''),
    [date, setDate] = useState(''),
    [sheet, setSheet] = useState(''),
    [alerts, setAlerts] = useState<Record<string, boolean>>({
      assignments: true,
      quotes: true,
      production: true,
      payments: true,
    });
  useEffect(() => {
    setName(settings?.studio_name || '');
    setArea(settings?.area || '');
    setPhone(settings?.phone || '');
    setDate(settings?.next_available || '');
    setAlerts(
      settings?.alerts || { assignments: true, quotes: true, production: true, payments: true },
    );
  }, [
    settings?.studio_name,
    settings?.area,
    settings?.phone,
    settings?.next_available,
    JSON.stringify(settings?.alerts),
  ]);
  const request = (kind: string, text: string) =>
    action.run(
      async () => {
        if (text.trim().length < 10)
          throw new Error('Add at least ten characters explaining your request.');
        await command('maker_request', { kind, body: text.trim() });
        setBody('');
        setSheet('');
      },
      'Request sent to Studio.',
      'Sending your request to Studio…',
    );
  const verifiedPayout = Boolean(settings?.payout_verified);
  const sheetTitle =
    sheet === 'category'
      ? 'Request a category assessment'
      : sheet === 'payout'
        ? verifiedPayout
          ? 'Change payout account'
          : 'Verify your payout account'
        : 'Request an availability change';
  const order = data?.orders.find((o) => o.id === id),
    q = data?.quotes.find((q) => q.id === order?.quote_id),
    totals = data ? makerTotals(data, id) : null;
  const history = (data?.maker_requests || []).filter(
    (r) => r.kind === section || (section === 'categories' && r.kind === 'category'),
  );
  return (
    <Gate>
      <Page editorial>
        <ProfileHeader title={titles[section] || 'Maker profile'} />
        {data?.role !== 'tailor' ? (
          <Notice error>Approved tailor access is required.</Notice>
        ) : (
          <>
            {section === 'studio' && (
              <View style={{ gap: 20 }}>
                <Card>
                  <Field label="Studio name" value={name} onChangeText={setName} />
                  <Field label="Studio area" value={area} onChangeText={setArea} />
                  <Field
                    label="Studio contact phone"
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                    hint="Only you and Studio operators can see this number."
                  />
                  <Button
                    title="Save studio details"
                    onPress={() =>
                      action.run(
                        () => command('maker_profile', { studio_name: name, area, phone }),
                        'Studio details saved.',
                        'Saving studio details…',
                      )
                    }
                  />
                </Card>
                <MenuGroup compact>
                  <MenuRow
                    compact
                    last
                    icon="pin"
                    title="Manage pickup addresses"
                    description="Where Studio can collect finished work"
                    onPress={() => router.push('/profile/addresses')}
                  />
                </MenuGroup>
              </View>
            )}
            {section === 'categories' && (
              <View style={{ gap: 18 }}>
                <Card>
                  {settings?.categories.length ? (
                    settings.categories.map((category, index, categories) => (
                      <MakerRow
                        key={category}
                        label={category
                          .replaceAll('_', ' ')
                          .replace(/^./, (letter) => letter.toUpperCase())}
                        value="Approved"
                        last={index === categories.length - 1}
                      />
                    ))
                  ) : (
                    <Txt muted variant="supporting">
                      Studio hasn’t recorded any approved categories yet.
                    </Txt>
                  )}
                </Card>
                <TaskSection title="Add a garment category" tone="soft">
                  <Txt muted variant="supporting">
                    New categories require a paid sample assessment and Studio approval.
                  </Txt>
                  <Button
                    title="Request category assessment"
                    onPress={() => {
                      setBody('');
                      setSheet('category');
                    }}
                  />
                </TaskSection>
              </View>
            )}
            {section === 'availability' && (
              <>
                <View
                  style={{
                    backgroundColor: '#E8EDDF',
                    padding: 18,
                    borderRadius: 20,
                    gap: 10,
                    marginTop: 18,
                  }}
                >
                  <Txt variant="title" style={{ fontWeight: '600' }}>
                    Make room for good work.
                  </Txt>
                  <Txt muted variant="supporting">
                    Capacity that respects your time. Studio reviews changes before assigning new
                    work.
                  </Txt>
                </View>
                <View style={{ flexDirection: 'row', gap: 9, marginVertical: 18 }}>
                  <MakerStat
                    value={`${data.orders.filter((o) => ['in_production', 'quality_check'].includes(o.status)).length} / ${settings?.capacity ?? 'Not recorded'}`}
                    label="Active production slots"
                  />
                  <MakerStat value={settings?.paused ? 'Paused' : 'Open'} label="New assignments" />
                </View>
                <View
                  style={{
                    padding: 16,
                    borderWidth: 1,
                    borderColor: c.line,
                    borderRadius: 16,
                    backgroundColor: c.surface,
                  }}
                >
                  <Txt variant="supporting" style={{ fontWeight: '600' }}>
                    Existing commitments stay active
                  </Txt>
                  <Txt variant="caption" muted>
                    Capacity and pauses are managed by Studio. A request below does not change a
                    delivery promise.
                  </Txt>
                </View>
                <View style={{ gap: 16, marginTop: 16 }}>
                  <DateField
                    label="Proposed next available date"
                    value={date}
                    onChangeText={setDate}
                  />
                  <Button
                    title="Request availability update"
                    onPress={() => {
                      if (
                        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
                        !Number.isFinite(Date.parse(date + 'T12:00:00'))
                      ) {
                        action.run(async () => {
                          throw new Error('Enter a valid date in YYYY-MM-DD format.');
                        });
                        return;
                      }
                      request(
                        'availability',
                        `Proposed next available date: ${date}. Please review my workload.`,
                      );
                    }}
                  />
                  <Button
                    secondary
                    title="Request pause on new assignments"
                    onPress={() => setSheet('availability')}
                  />
                </View>
              </>
            )}
            {section === 'payout' && (
              <View style={{ gap: 16 }}>
                <Card>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <View
                      style={{
                        backgroundColor: verifiedPayout ? c.mint : c.soft,
                        padding: 10,
                        borderRadius: 14,
                      }}
                    >
                      <Icon name={verifiedPayout ? 'shield' : 'earnings'} color={c.ink} />
                    </View>
                    <Txt
                      accessibilityRole="header"
                      variant="section"
                      style={{ flex: 1, fontWeight: '700' }}
                    >
                      {verifiedPayout ? 'Verified payout details' : 'Payout verification required'}
                    </Txt>
                  </View>
                  {settings?.payout_verified ? (
                    <View style={{ gap: 4 }}>
                      <Txt>{settings.payout_name}</Txt>
                      <Txt variant="supporting" muted>
                        {settings.payout_bank} · •••• {settings.payout_last4}
                      </Txt>
                    </View>
                  ) : (
                    <Txt variant="supporting" muted>
                      Ask Studio to verify your bank account securely before receiving payouts.
                    </Txt>
                  )}
                </Card>
                <Button
                  title={
                    verifiedPayout ? 'Request payout account change' : 'Request payout verification'
                  }
                  onPress={() => setSheet('payout')}
                />
                <Txt variant="caption" muted>
                  {verifiedPayout ? 'Studio verifies account changes before future payments. ' : ''}
                  Share bank details only during secure verification.
                </Txt>
              </View>
            )}
            {section === 'notifications' && (
              <View style={{ gap: 18 }}>
                <Card>
                  <Txt accessibilityRole="header" variant="section" style={{ fontWeight: '700' }}>
                    Alert preferences
                  </Txt>
                  <Txt variant="supporting" muted>
                    Choose which updates can alert you on your device.
                  </Txt>
                  <View>
                    {Object.entries({
                      assignments: 'New assignments',
                      quotes: 'Quote feedback',
                      production: 'Production updates',
                      payments: 'Payment updates',
                    }).map(([key, label], index) => (
                      <View
                        key={key}
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                          minHeight: 48,
                          paddingVertical: 8,
                          borderTopWidth: index ? 1 : 0,
                          borderColor: c.line,
                        }}
                      >
                        <Txt variant="supporting" style={{ flex: 1 }}>
                          {label}
                        </Txt>
                        <Switch
                          accessibilityLabel={label}
                          value={Boolean(alerts[key])}
                          onValueChange={(value) =>
                            setAlerts((previous) => ({ ...previous, [key]: value }))
                          }
                        />
                      </View>
                    ))}
                  </View>
                  <Button
                    title="Save notification preferences"
                    onPress={() =>
                      action.run(
                        () => command('maker_notifications', { alerts }),
                        'Preferences saved.',
                        'Saving your preferences…',
                      )
                    }
                  />
                </Card>
                <Card>
                  <Txt accessibilityRole="header" variant="section" style={{ fontWeight: '700' }}>
                    Device permission
                  </Txt>
                  <Txt variant="supporting" muted>
                    Allow TailorMade alerts on this device. You can change permission in system
                    settings.
                  </Txt>
                  <Button
                    secondary
                    title="Enable device notifications"
                    onPress={() => action.run(accounts.enablePush, 'Device notifications enabled.')}
                  />
                  {Platform.OS !== 'web' && !demo && (
                    <Button
                      secondary
                      title="Turn off device notifications"
                      onPress={() =>
                        action.run(accounts.disablePush, 'Device notifications turned off.')
                      }
                    />
                  )}
                </Card>
                <MenuGroup compact>
                  <MenuRow
                    compact
                    last
                    title="View updates"
                    icon="notification"
                    description="Read your updates in TailorMade anytime"
                    onPress={() => router.push('/notifications')}
                  />
                </MenuGroup>
              </View>
            )}
            {section === 'support' && (
              <>
                <Notice>
                  Only Studio support can see this request. It is not sent to the customer.
                </Notice>
                <Txt variant="caption" muted style={{ marginTop: 12 }}>
                  Include the job reference and what needs attention. Keep payout credentials out of
                  messages.
                </Txt>
                <View style={{ gap: 16, marginTop: 18 }}>
                  <Field label="How can we help?" value={body} onChangeText={setBody} multiline />
                  <Button title="Send to Studio only" onPress={() => request('support', body)} />
                </View>
              </>
            )}
            {section === 'earnings-help' && (
              <>
                <View style={{ marginVertical: 18 }}>
                  <Card>
                    {[
                      [
                        'Pay for making',
                        'Your agreed making charge. Received income counts recorded payments allocated to making.',
                      ],
                      [
                        'Materials money',
                        'Money for approved materials, shown separately from pay for making.',
                      ],
                      [
                        'Advances & balances',
                        'Negotiated advances are recorded by Studio. The remaining balance is released after inspection passes.',
                      ],
                      [
                        'Historical transfers',
                        'Unallocated historical payments remain separate until Studio reconciles them.',
                      ],
                      [
                        'Payment records',
                        'A transfer history, not a wallet. Service and delivery fees are excluded.',
                      ],
                    ].map(([title, text]) => (
                      <View key={title}>
                        <Txt variant="supporting" style={{ fontWeight: '600' }}>
                          {title}
                        </Txt>
                        <Txt variant="caption" muted>
                          {text}
                        </Txt>
                      </View>
                    ))}
                  </Card>
                </View>
                <TaskGuide compact guide="tailor-money" />
              </>
            )}
            {section === 'payments' && (
              <>
                <Txt variant="caption" muted style={{ marginVertical: 14 }}>
                  All recorded maker transfers. Amounts are separated by allocation.
                </Txt>
                {(data.maker_payments || []).map((p) => (
                  <View key={p.id} style={{ marginBottom: 16 }}>
                    <Card>
                      <Txt variant="supporting" style={{ fontWeight: '600' }}>
                        {data.orders.find((o) => o.id === p.order_id)?.title || 'Order payment'}
                      </Txt>
                      <Txt variant="caption" muted>
                        {new Date(p.created_at).toLocaleDateString()} ·{' '}
                        {p.reference || 'Historical reference unavailable'}
                      </Txt>
                      <MakerRow label="Transferred" value={money(p.amount_kobo)} />
                      <MakerRow
                        label="Pay for making"
                        value={p.making_kobo == null ? 'Unallocated' : money(p.making_kobo)}
                      />
                      <MakerRow
                        label="Materials money"
                        value={p.materials_kobo == null ? 'Unallocated' : money(p.materials_kobo)}
                      />
                      <TextLink
                        title="View order breakdown"
                        onPress={() =>
                          router.push({
                            pathname: '/maker/[section]',
                            params: { section: 'payment', id: p.order_id },
                          })
                        }
                      />
                    </Card>
                  </View>
                ))}
                {!data.maker_payments?.length && <Notice>No maker payments recorded yet.</Notice>}
              </>
            )}
            {section === 'payment' &&
              (order && q && totals ? (
                <>
                  <Txt variant="supporting" style={{ marginVertical: 16 }}>
                    {order.title}
                  </Txt>
                  <Card>
                    <MakerRow label="Agreed materials money" value={money(q.fabric_kobo)} />
                    <MakerRow label="Agreed pay for making" value={money(q.making_kobo)} />
                    <MakerRow
                      label="Total maker allocation"
                      value={money(q.fabric_kobo + q.making_kobo)}
                    />
                  </Card>
                  <View style={{ marginVertical: 16 }}>
                    <Card>
                      <MakerRow label="Materials money received" value={money(totals.materials)} />
                      <MakerRow label="Pay for making received" value={money(totals.making)} />
                      <MakerRow label="Unallocated transfers" value={money(totals.unallocated)} />
                      <MakerRow
                        label="Remaining maker balance"
                        value={money(Math.max(0, q.fabric_kobo + q.making_kobo - totals.received))}
                      />
                    </Card>
                  </View>
                  <Notice>
                    {['ready', 'dispatched', 'delivered'].includes(order.status)
                      ? 'Inspection passed. Ask Studio about any outstanding verified transfer.'
                      : 'Final balance requires a physical inspection pass. Pending or cancelled work may require reconciliation.'}
                  </Notice>
                  <TextLink
                    title="Ask about this payment"
                    onPress={() => router.push('/maker/support')}
                  />
                </>
              ) : (
                <Notice error>Payment details unavailable.</Notice>
              ))}
            {section === 'account' && (
              <>
                <View style={{ gap: 16, marginTop: 18 }}>
                  <Button
                    secondary
                    title="Personal details"
                    onPress={() => router.push('/profile/details')}
                  />
                  <Button
                    secondary
                    title="Privacy & my data"
                    onPress={() => router.push('/profile/privacy')}
                  />
                  <SignOutRow />
                </View>
              </>
            )}
            {!sheet && Boolean(action.message) && (
              <View style={{ marginTop: 16 }}>
                <Notice error={action.failed} tone="success">
                  {action.message}
                </Notice>
              </View>
            )}
            {history.map((r) => (
              <View key={r.id} style={{ marginTop: 16 }}>
                <Card>
                  <Txt variant="caption" muted>
                    {r.status} · {new Date(r.created_at).toLocaleDateString()}
                  </Txt>
                  <Txt variant="caption">{r.body}</Txt>
                  {r.response ? (
                    <Txt variant="caption" muted>
                      Studio: {r.response}
                    </Txt>
                  ) : null}
                </Card>
              </View>
            ))}
            {demo && <PreviewNote role="tailor" />}
            <Sheet open={!!sheet} title={sheetTitle} onClose={() => setSheet('')}>
              <Txt variant="supporting" muted>
                {sheet === 'payout'
                  ? 'Studio will arrange a secure verification session. Share your bank details during that session.'
                  : sheet === 'category'
                    ? 'Tell Studio which garment category you’d like to add. Studio will follow up about the paid sample assessment.'
                    : 'Describe the change you need. Studio will review your request.'}
              </Txt>
              {sheet !== 'payout' && (
                <Field
                  label="Request details"
                  placeholder={
                    sheet === 'category'
                      ? 'Describe the garments you want to make'
                      : 'Describe your availability change'
                  }
                  hint="Enter at least 10 characters."
                  value={body}
                  onChangeText={setBody}
                  multiline
                  style={{ minHeight: 104, textAlignVertical: 'top' }}
                />
              )}
              {action.failed && Boolean(action.message) && <Notice error>{action.message}</Notice>}
              <Button
                title="Send request to Studio"
                disabled={sheet !== 'payout' && body.trim().length < 10}
                onPress={() =>
                  request(
                    sheet,
                    sheet === 'payout'
                      ? verifiedPayout
                        ? 'Please arrange a secure verification session to change my payout account.'
                        : 'Please arrange a secure verification session for my payout account.'
                      : body,
                  )
                }
              />
            </Sheet>
          </>
        )}
      </Page>
    </Gate>
  );
}
