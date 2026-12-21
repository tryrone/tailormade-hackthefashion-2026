import { submissionLoading } from './submissionLoading';
import { brandColors } from '@tailormade/core';
import React, { useContext, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import {
  measurements,
  money,
  policy,
  type MeasurementKey,
  type Order,
  type Quote,
} from '@tailormade/core';
import { SheetScrollContext } from './Sheet';
import { fonts } from './typography';
import { dateSummary } from './dates';
import { Button, Card, Eyebrow, Notice, Txt } from './ui';

function PriceHeading({ children }: { children: React.ReactNode }) {
  return (
    <Txt
      accessibilityRole="header"
      variant="title"
      style={{ fontFamily: fonts.display, letterSpacing: -1 }}
    >
      {children}
    </Txt>
  );
}

export const designLabels: Record<string, string> = {
  fabric: 'Fabric',
  colour: 'Colour',
  cut: 'Shape and style',
  fit: 'Agreed fit',
  details: 'Details and changes from your photo',
  production_date: 'Making finished by',
  delivery_start: 'Delivery from',
  delivery_end: 'Delivery by',
};

export function ReviewDetails({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 12, borderTopWidth: 1, borderColor: brandColors.line, paddingTop: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ minHeight: 48, justifyContent: 'center' }}
      >
        <Txt style={{ fontWeight: '600' }}>
          {title} · {open ? 'Hide' : 'Show'}
        </Txt>
      </Pressable>
      {open && children}
    </View>
  );
}

/** Review is local presentation only. Each consequential action stays explicit and server checked. */
export function CustomerPriceReview({
  order,
  quote,
  demo,
  onApprove,
  onPay,
  onHelp,
  onPreview,
  onGuide,
}: {
  order: Order;
  quote: Quote;
  demo: boolean;
  onApprove: () => Promise<unknown>;
  onPay: () => Promise<unknown>;
  onHelp: () => void;
  onPreview?: () => void;
  onGuide: () => void;
}) {
  const [review, setReview] = useState(false);
  const resetScroll = useContext(SheetScrollContext);
  useLayoutEffect(() => {
    resetScroll();
  }, [review, resetScroll]);
  const [approved, setApproved] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const canApprove = quote.status === 'published' && order.status === 'awaiting_payment';
  const canPay = quote.status === 'approved' && order.status === 'awaiting_payment';
  async function run(fn: () => Promise<unknown>, success: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await fn();
      setFailed(false);
      setMessage(success);
    } catch {
      setFailed(true);
      setMessage(
        demo
          ? 'Sample preview is read-only.'
          : 'We could not confirm the update. Check this request again before trying. Your choices are still here.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Button secondary title="Help with this price" disabled={busy} onPress={onGuide} />
      <Eyebrow>PRICE · VERSION {quote.version}</Eyebrow>
      <Card>
        <Txt variant="supporting">Full price · Nigerian naira (NGN)</Txt>
        <PriceHeading>{money(quote.total_kobo)}</PriceHeading>
        <Txt muted variant="supporting">
          Includes fabric, making, service and delivery.
        </Txt>
        {canApprove && (
          <Txt>Check the details first. Agreeing to this price does not take payment.</Txt>
        )}
        {canPay && (
          <Txt>Amount due now: {money(quote.total_kobo)}. Payment is a separate step.</Txt>
        )}
        {!canApprove && !canPay && (
          <Txt muted>This is the saved price. Your request status shows what happens next.</Txt>
        )}
      </Card>
      {message && <Notice error={failed}>{message}</Notice>}
      {!review ? (
        <>
          <PriceHeading>What will be made</PriceHeading>
          {Object.entries(order.approved_spec ?? quote.spec).map(([key, value]) => (
            <View key={key} style={{ gap: 4 }}>
              <Txt muted variant="supporting">
                {designLabels[key] ?? key.replaceAll('_', ' ')}
              </Txt>
              <Txt>
                {['production_date', 'delivery_start', 'delivery_end'].includes(key)
                  ? dateSummary(String(value))
                  : value}
              </Txt>
            </View>
          ))}
          <Txt muted variant="supporting">
            These dates belong to this price. Your original preferred date was{' '}
            {dateSummary(order.desired_date)}.
          </Txt>
          <ReviewDetails title="How the price adds up">
            {(
              [
                ['Fabric', quote.fabric_kobo],
                ['Making', quote.making_kobo],
                ['Service', quote.service_kobo],
                ['Delivery', quote.delivery_kobo],
              ] as const
            ).map(([label, value]) => (
              <View
                key={label}
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <Txt>{label}</Txt>
                <Txt>{money(value)}</Txt>
              </View>
            ))}
          </ReviewDetails>
          <ReviewDetails title="Measurements for this request">
            <Txt muted>
              These saved measurements are what your tailor will use. A model picture does not
              replace them.
            </Txt>
            {Object.entries(order.measurement_snapshot ?? {}).map(([key, value]) => (
              <View
                key={key}
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <Txt>{measurements[key as MeasurementKey]?.[0] ?? key}</Txt>
                <Txt>{value} cm</Txt>
              </View>
            ))}
          </ReviewDetails>
          <ReviewDetails title="Delivery address">
            <Txt>{order.address}</Txt>
          </ReviewDetails>
          {canApprove && (
            <Button title="Next: check and agree" disabled={busy} onPress={() => setReview(true)} />
          )}
          {canPay && (
            <>
              <Notice>
                Only a checked payment updates your order. Closing the payment page is not proof of
                payment.
              </Notice>
              <Button
                title={`Pay ${money(quote.total_kobo)} securely`}
                disabled={demo || busy}
                onPress={() =>
                  run(
                    onPay,
                    'Payment page opened. Check your request for the confirmed payment status.',
                  )
                }
              />
            </>
          )}
          <Button secondary title="Ask about this price" disabled={busy} onPress={onHelp} />
          {onPreview && (
            <Button secondary title="Preview outfit" disabled={busy} onPress={onPreview} />
          )}
        </>
      ) : (
        <>
          <PriceHeading>Check before you agree</PriceHeading>
          <Txt>
            You are agreeing to version {quote.version} of this design, price and dates. You will
            choose whether to pay on the next screen.
          </Txt>
          <PriceHeading>Fit and help</PriceHeading>
          <Txt variant="supporting">{policy.fit}</Txt>
          <PriceHeading>Cancellation</PriceHeading>
          <Txt variant="supporting">{policy.cancellation}</Txt>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Switch
              accessibilityLabel="Approve specification, quote, and policies"
              value={approved}
              onValueChange={setApproved}
              disabled={busy}
            />
            <View style={{ flex: 1 }}>
              <Txt>I agree to this design, price, dates and the policies above.</Txt>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Switch
              accessibilityLabel="Confirm order measurement snapshot"
              value={confirmed}
              onValueChange={setConfirmed}
              disabled={busy}
            />
            <View style={{ flex: 1 }}>
              <Txt>
                I checked the measurements saved with this request. They are current and correct.
              </Txt>
            </View>
          </View>
          <Button
            title="Agree to this price"
            disabled={!canApprove || !approved || !confirmed || busy}
            onPress={() =>
              run(
                () => submissionLoading.run('Confirming your price…', onApprove),
                'Price agreed. You can now choose to pay securely.',
              )
            }
          />
          <Button
            secondary
            icon="back"
            title="Back to design and price"
            disabled={busy}
            onPress={() => setReview(false)}
          />
          <Button secondary title="Ask about this price" disabled={busy} onPress={onHelp} />
        </>
      )}
    </>
  );
}
