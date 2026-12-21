import React from 'react';
import { TaskSection } from './DesignSystem';
import { OrderCardDestination, RecordedEventConnector } from './OrderMotion';
import { View } from 'react-native';
import { money, type Order } from '@tailormade/core';
import { customerNextAction } from './outfitFlow';
import { dateSummary } from './dates';
import { Button, Status, Txt, light as c } from './ui';
import { Icon, type IconName } from './Icon';
import { MotionPressable } from './MotionFeedback';
import { StyleLookArt } from './StyleLookArt';
import { Sheet } from './Sheet';
import { OutfitHeader, OutfitRow, ReferenceImage } from './OutfitUI';

export function CustomerOrderOverview({
  order,
  reference,
  hasReference = Boolean(reference),
  referenceFailed = false,
  onRetryReference,
  publishedQuote,
  pendingChange,
  hasIssue,
  onPanel,
}: {
  order: Order;
  reference?: string;
  hasReference?: boolean;
  referenceFailed?: boolean;
  onRetryReference?: () => void;
  publishedQuote: boolean;
  pendingChange: boolean;
  hasIssue: boolean;
  onPanel: (key: string) => void;
}) {
  const next = customerNextAction(order, publishedQuote, pendingChange, hasIssue);
  const targets: Record<string, [string, string]> = {
    quote: [
      'Specification & quote',
      order.status === 'awaiting_payment' && order.approved_spec
        ? 'Review payment'
        : 'Check your price',
    ],
    changes: ['Proposed changes', 'Check the change'],
    messages: ['Activity', 'See the journey'],
    delivery: ['Delivery', 'View delivery'],
    help: ['Help & feedback', 'Get help'],
  };
  const deadline =
    order.status === 'awaiting_payment' &&
    order.reservation_expires_at &&
    Number.isFinite(Date.parse(order.reservation_expires_at))
      ? order.reservation_expires_at
      : null;
  return (
    <>
      <OutfitHeader title="" fallback="/orders" backLabel="Back to orders" />
      <OrderCardDestination orderId={order.id}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          {hasReference ? (
            <ReferenceImage
              uri={reference}
              label="Private order reference"
              width={thumbnail.width}
              height={thumbnail.height}
              compact
              unavailable={referenceFailed}
              onRetry={onRetryReference}
            />
          ) : (
            <View style={thumbnail}>
              <StyleLookArt kind={order.garment} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 8 }}>
            <Txt variant="caption" muted>
              #{order.id.slice(-6).toUpperCase()} · Made to order
            </Txt>
            <Txt accessibilityRole="header" variant="title">
              {order.title}
            </Txt>
            <Status value={order.status} />
            <Txt variant="supporting" muted>
              {[order.approved_spec?.fabric, `${order.fit} fit`].filter(Boolean).join(' · ')}
            </Txt>
          </View>
        </View>
      </OrderCardDestination>
      <TaskSection tone="mint">
        <Txt variant="caption" muted style={{ letterSpacing: 1.5, fontWeight: '700' }}>
          UP NEXT
        </Txt>
        <Txt accessibilityRole="header" variant="section" style={{ fontWeight: '600' }}>
          {next.title}
        </Txt>
        <Txt variant="body" muted>
          {next.detail}
        </Txt>
        {deadline && (
          <Txt variant="supporting">
            {Date.parse(deadline) <= Date.now()
              ? 'Reservation expired. Review your payment status before retrying.'
              : `Reservation ends ${new Date(deadline).toLocaleString()}`}
          </Txt>
        )}
        {targets[next.target] && (
          <Button
            tone="ink"
            title={targets[next.target][1]}
            onPress={() => onPanel(targets[next.target][0])}
          />
        )}
      </TaskSection>
    </>
  );
}
const thumbnail = {
  width: 104,
  height: 104,
  borderRadius: 20,
  overflow: 'hidden',
  backgroundColor: c.soft,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

function OrderAction({
  title,
  description,
  icon,
  onPress,
}: {
  title: string;
  description: string;
  icon: IconName;
  onPress: () => void;
}) {
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        gap: 12,
        borderBottomWidth: 1,
        borderColor: c.line,
        opacity: pressed ? 0.76 : 1,
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 12,
          backgroundColor: c.soft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={18} color={c.ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt variant="supporting" style={{ fontWeight: '700' }}>
          {title}
        </Txt>
        <Txt muted variant="caption">
          {description}
        </Txt>
      </View>
      <Icon name="forward" size={17} color={c.ink} />
    </MotionPressable>
  );
}

export function CustomerOrderSections({
  order,
  active,
  onPanel,
  onClose,
  hasQuote,
  hasChanges,
  events,
  unread,
  onPreview,
}: {
  order: Order;
  active: string;
  onPanel: (key: string) => void;
  onClose: (key: string) => void;
  hasQuote: boolean;
  hasChanges: boolean;
  unread: boolean;
  onPreview?: () => void;
  events: { id: string; kind: string; created_at: string }[];
}) {
  const canCancel = ![
    'dispatched',
    'delivered',
    'cancelled',
    'refunded',
    'refund_pending',
    'cancel_requested',
  ].includes(order.status);
  return (
    <View>
      <OrderAction
        title={unread ? 'Message the team · Unread' : 'Message the team'}
        description={
          unread ? 'A new update in your private conversation' : 'Your private outfit conversation'
        }
        icon="message"
        onPress={() => onPanel('Messages')}
      />
      <OrderAction
        title="Design & details"
        description="Your reference, preferences and measurements"
        icon="garment"
        onPress={() => onPanel('Outfit')}
      />
      <OrderAction
        title="Track my outfit"
        description="Updates, dates and progress photos"
        icon="clock"
        onPress={() => onPanel('Activity')}
      />
      {onPreview && (
        <OrderAction
          title="Preview outfit"
          description="Explore the style on a model"
          icon="eye"
          onPress={onPreview}
        />
      )}
      <OrderAction
        title="Need a hand?"
        description="Help and support for this outfit"
        icon="help"
        onPress={() => onPanel('Help & feedback')}
      />
      {(canCancel || order.delivered_at) && (
        <OrderAction
          title="Order options"
          description={order.delivered_at ? 'Share feedback' : 'Cancellation options'}
          icon="more"
          onPress={() => onPanel('Order options')}
        />
      )}
      <Sheet open={active === 'Outfit'} title="Design & details" onClose={() => onClose('Outfit')}>
        <OutfitRow
          title="Outfit details"
          description={order.brief || 'Your outfit preferences'}
          onPress={() => onPanel('Design brief')}
        />
        <OutfitRow
          title="Outfit and progress photos"
          onPress={() => onPanel('Reference & progress photos')}
        />
        <OutfitRow
          title="My measurements"
          description="The measurements saved with this request"
          onPress={() => onPanel('Relevant measurements')}
        />
        {hasQuote && (
          <OutfitRow title="Design and price" onPress={() => onPanel('Specification & quote')} />
        )}
        {hasChanges && (
          <OutfitRow title="Proposed changes" onPress={() => onPanel('Proposed changes')} />
        )}
      </Sheet>
      <Sheet
        open={active === 'Delivery & payment'}
        title="Delivery & payment"
        onClose={() => onClose('Delivery & payment')}
      >
        <Txt variant="supporting" muted>
          Preferred date: {dateSummary(order.desired_date)}. Confirmed dates are shown in your
          approved quote.
        </Txt>
        <OutfitRow
          title="Delivery & budget"
          description={order.address}
          onPress={() => onPanel('Delivery & budget')}
        />
        {hasQuote && (
          <OutfitRow
            title="Design and price"
            description="Design, price and payment records"
            onPress={() => onPanel('Specification & quote')}
          />
        )}
        {(order.tracking || order.status === 'dispatched') && (
          <OutfitRow
            title="Delivery"
            description={order.tracking || 'Confirm receipt when your outfit arrives'}
            onPress={() => onPanel('Delivery')}
          />
        )}
      </Sheet>
      <Sheet
        open={active === 'Activity'}
        title="Track my outfit"
        onClose={() => onClose('Activity')}
      >
        <OutfitRow
          title="Delivery & payment"
          description={`${money(order.budget_kobo)} budget · Dates and payment details`}
          onPress={() => onPanel('Delivery & payment')}
        />
        <OutfitRow
          title="Outfit and progress photos"
          onPress={() => onPanel('Reference & progress photos')}
        />
        {events.length ? (
          events.map((e, index) => (
            <View key={e.id} style={{ flexDirection: 'row', gap: 14, minHeight: 76 }}>
              <View style={{ width: 32, alignItems: 'center' }}>
                <View
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    backgroundColor: c.soft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="check" size={16} color={c.accent} />
                </View>
                {index < events.length - 1 && (
                  <RecordedEventConnector active={active === 'Activity'} color={c.accent} />
                )}
              </View>
              <View style={{ flex: 1, gap: 5, paddingBottom: 20 }}>
                <Txt style={{ textTransform: 'capitalize' }}>{e.kind.replaceAll('_', ' ')}</Txt>
                <Txt muted variant="supporting">
                  {new Date(e.created_at).toLocaleString()}
                </Txt>
              </View>
            </View>
          ))
        ) : (
          <Txt muted>No recorded updates yet.</Txt>
        )}
      </Sheet>
      <Sheet
        open={active === 'Order options'}
        title="Order options"
        onClose={() => onClose('Order options')}
      >
        {canCancel && (
          <OutfitRow title="Cancel request" onPress={() => onPanel('Cancel request')} />
        )}
        {order.delivered_at && (
          <OutfitRow title="Share feedback" onPress={() => onPanel('Share feedback')} />
        )}
      </Sheet>
    </View>
  );
}
