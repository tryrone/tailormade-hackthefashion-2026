import { StylistArt } from './StylistArt';
import { ScreenHeading } from './DesignSystem';
import { OrderFilters, matchesOrderFilter, type OrderFilter } from './OrderFilters';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, View } from 'react-native';
import { router } from 'expo-router';
import { money, type Order } from '@tailormade/core';
import { service, useApp } from './state';
import { Button, Card, Heading, Page, PreviewNote, Txt, light as c, Status } from './ui';
import { Icon } from './Icon';
import { SignOutRow } from './SignOutRow';
import { MenuGroup, MenuRow, TextLink } from './ProfileUI';
import { TaskGuide } from './TaskGuide';
import { HomeHeader } from './HomeHeader';
import { MotionPressable } from './MotionFeedback';
import { useMotionPreference } from './useMotionPreference';
import { motion } from './motion';
import { makerNextStep, makerStage, makerTotals } from './maker';
function MakingTransferBar({
  amount,
  maximum,
  index,
  label,
}: {
  amount: number;
  maximum: number;
  index: number;
  label: string;
}) {
  const reduced = useMotionPreference();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    progress.stopAnimation();
    if (reduced) progress.setValue(1);
    else
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.chart,
        delay: index * motion.stagger,
        useNativeDriver: true,
      }).start();
    return () => progress.stopAnimation();
  }, [progress, reduced, index]);
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${money(amount)} received for making`}
      style={{ flex: 1, height: 90, justifyContent: 'flex-end', gap: 6 }}
    >
      <Animated.View
        style={{
          height: Math.max(3, (64 * amount) / Math.max(1, maximum)),
          backgroundColor: c.lime,
          borderTopLeftRadius: 6,
          borderTopRightRadius: 6,
          transformOrigin: 'bottom',
          transform: [{ scaleY: reduced ? 1 : progress }],
        }}
      />
      <Txt variant="caption" style={{ color: c.mint, textAlign: 'center' }}>
        {index + 1}
      </Txt>
    </View>
  );
}
export function MakerTop() {
  const { data } = useApp();
  const unread = data?.notifications.filter((notification) => !notification.read_at).length || 0;
  return <HomeHeader studio unread={unread} />;
}
export function MakerRow({
  label,
  value,
  note,
  last = false,
}: {
  label: string;
  value: string;
  note?: string;
  last?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 12,
        justifyContent: 'space-between',
        borderBottomWidth: last ? 0 : 1,
        borderColor: c.line,
        paddingVertical: 12,
      }}
    >
      <View style={{ flex: 1 }}>
        <Txt variant="caption">{label}</Txt>
        {note ? (
          <Txt variant="caption" muted>
            {note}
          </Txt>
        ) : null}
      </View>
      <Txt variant="caption" style={{ flex: 1, textAlign: 'right', fontWeight: '600' }}>
        {value}
      </Txt>
    </View>
  );
}
export function MakerStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0, backgroundColor: c.soft, padding: 13, borderRadius: 15 }}>
      <Txt variant="title" style={{ fontWeight: '600', letterSpacing: -1 }}>
        {value}
      </Txt>
      <Txt variant="caption" muted>
        {label}
      </Txt>
    </View>
  );
}
export function MakerOrderCard({ order }: { order: Order }) {
  const { data, demo } = useApp();
  const path = data?.attachments.find(
    (a) => a.order_id === order.id && a.kind === 'reference',
  )?.path;
  const [photo, setPhoto] = useState<{ path: string; uri: string } | null>(null);
  useEffect(() => {
    let active = true;
    setPhoto(null);
    if (path && !demo)
      void service
        .image(path)
        .then((uri) => {
          if (active) setPhoto({ path, uri });
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [path, demo, data?.profile.id]);
  const next = makerNextStep(order, data);
  const status = makerStage(order, data);
  const showNextAction = next.attention && next.action !== status;
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={[order.title, status, showNextAction ? next.action : null]
        .filter(Boolean)
        .join('. ')}
      onPress={() => router.push(`/order/${order.id}`)}
      style={{ marginBottom: 12 }}
    >
      <Card>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          {photo?.path === path && photo ? (
            <Image
              source={{ uri: photo.uri }}
              resizeMode="contain"
              style={{ width: 66, height: 82, borderRadius: 12, backgroundColor: c.soft }}
              onError={() => setPhoto(null)}
            />
          ) : (
            <View
              style={{
                width: 66,
                height: 82,
                borderRadius: 12,
                backgroundColor: c.soft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="garment" color={c.ink} />
            </View>
          )}
          <View style={{ flex: 1, gap: 5 }}>
            <Txt variant="caption" muted>
              TM / {order.id.slice(-6).toUpperCase()}
            </Txt>
            <Txt variant="body" style={{ fontWeight: '700' }}>
              {order.title}
            </Txt>
            <Status value={status} />
            {showNextAction && (
              <Txt variant="caption" style={{ color: c.accent, fontWeight: '600' }}>
                {next.action}
              </Txt>
            )}
          </View>
          <Icon name="next" size={18} color={c.muted} />
        </View>
      </Card>
    </MotionPressable>
  );
}
export function MakerWorkroom() {
  const { data, demo, refresh, error } = useApp();
  if (!data) return null;
  const settings = data.maker_settings?.find((s) => s.user_id === data.profile.id),
    jobs = data.orders
      .filter((o) => makerNextStep(o, data).attention)
      .sort((a, b) => {
        const rank = (o: Order) =>
          o.status === 'assigned' ? (o.accepted_at ? 1 : 0) : o.status === 'paid' ? 2 : 3;
        return rank(a) - rank(b);
      });
  const newRequests = data.orders.filter((o) => o.status === 'assigned' && !o.accepted_at).length;
  return (
    <Page editorial liquidRefresh={!demo} onRefresh={refresh} refreshError={Boolean(error)}>
      <MakerTop />
      <ScreenHeading
        title="Today in your studio"
        subtitle={`Welcome back, ${data.profile.name.split(' ')[0]}.`}
      />
      <View style={{ gap: 16 }}>
        <View
          style={{
            backgroundColor: c.mint,
            padding: 18,
            gap: 12,
            borderRadius: 22,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1, gap: 8 }}>
            <Txt accessibilityRole="header" variant="section" style={{ fontWeight: '700' }}>
              {jobs.length ? 'Needs your attention' : 'You’re all caught up'}
            </Txt>
            <Txt muted variant="supporting">
              {jobs.length
                ? `${jobs.length} ${jobs.length === 1 ? 'job needs' : 'jobs need'} action${newRequests ? `, including ${newRequests} new ${newRequests === 1 ? 'request' : 'requests'}` : ''}.`
                : 'New assignments and jobs that need action will appear here.'}
            </Txt>
          </View>
          {!jobs.length && (
            <View style={{ width: 74, height: 90 }}>
              <StylistArt pose="maker" decorative />
            </View>
          )}
        </View>
        {jobs.map((o) => (
          <MakerOrderCard key={o.id} order={o} />
        ))}
        <MenuGroup compact>
          <MenuRow
            compact
            title="See all jobs"
            icon="orders"
            onPress={() => router.push('/orders')}
          />
          <MenuRow
            compact
            last
            icon="maker"
            title="Your capacity"
            description={
              settings?.paused ? 'New assignments paused by Studio' : 'Review availability'
            }
            onPress={() => router.push('/maker/availability')}
          />
        </MenuGroup>
      </View>
      <TaskGuide compact guide="tailor-jobs" />
      {demo && <PreviewNote role="tailor" />}
    </Page>
  );
}
export function MakerOrders() {
  const { data, demo, refresh, error, hasMore, loadMore } = useApp(),
    [filter, setFilter] = useState<OrderFilter>('All');
  if (!data) return null;
  const orders = data.orders.filter((o) => matchesOrderFilter(o, filter));
  return (
    <Page editorial liquidRefresh={!demo} onRefresh={refresh} refreshError={Boolean(error)}>
      <MakerTop />
      <ScreenHeading title="Jobs" subtitle="Review assignments and track work in progress." />
      <OrderFilters wrap value={filter} onChange={setFilter} orders={data.orders} />
      <View key={filter}>
        {orders.map((o) => (
          <MakerOrderCard key={o.id} order={o} />
        ))}
      </View>
      {hasMore && <Button secondary title="Load more jobs" onPress={() => void loadMore()} />}
      {!orders.length && (
        <Card>
          <Txt variant="section" style={{ fontWeight: '700' }}>
            {filter === 'All' ? 'No assigned jobs yet' : `No jobs · ${filter.toLowerCase()}`}
          </Txt>
          <Txt muted variant="caption">
            {filter === 'All'
              ? 'Assignments from Studio will appear here.'
              : 'Choose All to see your full job list.'}
          </Txt>
        </Card>
      )}
      {demo && <PreviewNote role="tailor" />}
    </Page>
  );
}
export function MakerEarnings() {
  const { data, demo } = useApp();
  if (!data) return null;
  if (data.role !== 'tailor')
    return (
      <Page>
        <Heading>Maker access required.</Heading>
      </Page>
    );
  const totals = makerTotals(data),
    committed = data.orders.filter((o) =>
      ['paid', 'in_production', 'quality_check', 'ready', 'dispatched', 'delivered'].includes(
        o.status,
      ),
    );
  const recentMaking = [...(data.maker_payments || [])]
    .filter((p) => p.making_kobo != null && p.making_kobo > 0)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 6)
    .reverse();
  const maximumMaking = Math.max(1, ...recentMaking.map((p) => p.making_kobo || 0));
  const allocation = committed.reduce((sum, o) => {
    const q = data.quotes.find((q) => q.id === o.quote_id);
    return (
      sum +
      Math.max(0, (q?.fabric_kobo || 0) + (q?.making_kobo || 0) - makerTotals(data, o.id).received)
    );
  }, 0);
  return (
    <Page editorial>
      <MakerTop />
      <ScreenHeading title="Money" subtitle="Track recorded transfers and pay by job." />
      <View style={{ padding: 20, borderRadius: 19, backgroundColor: c.ink, marginBottom: 12 }}>
        <Txt variant="caption" style={{ color: c.soft }}>
          PAY FOR MAKING · RECORDED TRANSFERS
        </Txt>
        <Txt
          variant="hero"
          style={{
            color: c.bg,
            fontWeight: '600',
            fontSize: 42,
            lineHeight: 48,
            letterSpacing: -2,
            marginVertical: 12,
          }}
        >
          {money(totals.making)}
        </Txt>
        <Txt variant="caption" style={{ color: c.soft }}>
          Money recorded as paid for your making work. Money for materials is separate.
        </Txt>
        {recentMaking.length > 0 && (
          <>
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 20 }}>
              {recentMaking.map((payment, index) => (
                <MakingTransferBar
                  key={payment.id}
                  amount={payment.making_kobo || 0}
                  maximum={maximumMaking}
                  index={index}
                  label={`Transfer ${index + 1}, ${new Date(payment.created_at).toLocaleDateString()}`}
                />
              ))}
            </View>
            <Txt variant="caption" style={{ color: c.mint, marginTop: 8 }}>
              Latest {recentMaking.length} recorded making transfers · oldest to newest
            </Txt>
          </>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 9, marginBottom: 18 }}>
        <MakerStat value={money(totals.materials)} label="Materials money received" />
        <MakerStat value={money(allocation)} label="Not yet paid for jobs" />
      </View>
      {totals.unallocated > 0 && (
        <Card>
          <Txt variant="supporting">Transfers not yet split: {money(totals.unallocated)}</Txt>
          <Txt variant="caption" muted>
            Studio must check how much is for making and how much is for materials.
          </Txt>
        </Card>
      )}
      <MenuGroup compact>
        <MenuRow
          compact
          icon="clock"
          title="Payment history"
          onPress={() => router.push('/maker/payments')}
        />
        <MenuRow
          compact
          icon="earnings"
          title="Payout details"
          onPress={() => router.push('/maker/payout')}
        />
        <MenuRow
          compact
          last
          icon="help"
          title="Understand my money"
          onPress={() => router.push('/maker/earnings-help')}
        />
      </MenuGroup>
      <Txt variant="body" style={{ fontWeight: '600', marginVertical: 10 }}>
        By job
      </Txt>
      {committed.map((o) => {
        const t = makerTotals(data, o.id),
          q = data.quotes.find((q) => q.id === o.quote_id);
        return (
          <View key={o.id} style={{ marginBottom: 14 }}>
            <Card>
              <Txt variant="body" style={{ fontWeight: '600' }}>
                {o.title}
              </Txt>
              <MakerRow label="Making agreed" value={money(q?.making_kobo || 0)} />
              <MakerRow label="Making received" value={money(t.making)} />
              <Txt variant="caption" muted>
                {makerStage(o, data)} · Remaining payments are subject to inspection and
                reconciliation.
              </Txt>
              <TextLink
                title={`Payment breakdown: ${o.title}`}
                onPress={() =>
                  router.push({
                    pathname: '/maker/[section]',
                    params: { section: 'payment', id: o.id },
                  })
                }
              />
            </Card>
          </View>
        );
      })}
      {!committed.length && (
        <Card>
          <Txt>No paid orders yet.</Txt>
        </Card>
      )}
      <Txt variant="caption" muted style={{ marginTop: 14 }}>
        No wallet or withdrawal balance. Platform fees and delivery are excluded from your earnings.
      </Txt>
      {demo && <PreviewNote role="tailor" />}
    </Page>
  );
}
export function MakerProfile() {
  const { data, demo, switchRole } = useApp();
  if (!data) return null;
  const studio = data.maker_settings?.find((settings) => settings.user_id === data.profile.id);
  const name = studio?.studio_name?.trim() || data.profile.name?.trim() || 'Your studio';
  const unread = data.notifications.filter((item) => !item.read_at).length;
  return (
    <Page>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <Txt accessibilityRole="header" variant="title" style={{ flex: 1, letterSpacing: -0.4 }}>
          Studio account
        </Txt>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="View updates"
          accessibilityHint={unread ? `${unread} unread updates` : undefined}
          onPress={() => router.push('/notifications')}
          style={({ pressed }) => ({
            width: 48,
            height: 48,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: c.line,
            backgroundColor: pressed ? c.soft : c.surface,
            alignItems: 'center',
            justifyContent: 'center',
          })}
        >
          <Icon name="notification" size={20} color={c.ink} />
          {unread > 0 && (
            <View
              style={{
                position: 'absolute',
                top: 8,
                right: 8,
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: c.accent,
              }}
            />
          )}
        </MotionPressable>
      </View>
      <View style={{ padding: 16, gap: 12, backgroundColor: c.lavender, borderRadius: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            aria-hidden
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.surface,
            }}
          >
            <Icon name="maker" size={24} color={c.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Txt accessibilityRole="header" variant="section">
              {name}
            </Txt>
            {!!studio?.area && (
              <Txt muted variant="supporting">
                {studio.area}
              </Txt>
            )}
          </View>
        </View>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Studio details"
          accessibilityHint="Edit your studio information"
          onPress={() => router.push('/maker/studio')}
          style={({ pressed }) => ({
            minHeight: 48,
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: 12,
            backgroundColor: c.surface,
            opacity: pressed ? 0.75 : 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          })}
        >
          <Txt variant="supporting" style={{ flex: 1, fontWeight: '700', color: c.accentPressed }}>
            Studio details
          </Txt>
          <Icon name="next" size={16} color={c.accentPressed} />
        </MotionPressable>
      </View>
      <View style={{ gap: 8, marginTop: 8 }}>
        <Txt accessibilityRole="header" variant="section">
          Workroom
        </Txt>
        <MenuGroup compact>
          <MenuRow
            compact
            title="Approved garment categories"
            icon="maker"
            onPress={() => router.push('/maker/categories')}
          />
          <MenuRow
            compact
            title="Availability & capacity"
            description={studio?.paused ? 'New assignments paused' : undefined}
            icon="calendar"
            onPress={() => router.push('/maker/availability')}
          />
          <MenuRow
            compact
            last
            title="Payout details"
            description={studio?.payout_verified ? 'Verified payout account' : undefined}
            icon="earnings"
            onPress={() => router.push('/maker/payout')}
          />
        </MenuGroup>
      </View>
      <View style={{ gap: 8, marginTop: 8 }}>
        <Txt accessibilityRole="header" variant="section">
          Preferences
        </Txt>
        <MenuGroup compact>
          <MenuRow
            compact
            title="Personal details"
            icon="account"
            onPress={() => router.push('/profile/details')}
          />
          <MenuRow
            compact
            title="Notification preferences"
            icon="notification"
            onPress={() => router.push('/maker/notifications')}
          />
          <MenuRow
            compact
            last
            title="Privacy & account"
            icon="shield"
            onPress={() => router.push('/profile/privacy')}
          />
        </MenuGroup>
      </View>
      <View style={{ gap: 8, marginTop: 8 }}>
        <Txt accessibilityRole="header" variant="section">
          Support
        </Txt>
        <MenuGroup compact>
          <MenuRow
            compact
            title="Maker support"
            icon="message"
            onPress={() => router.push('/maker/support')}
          />
          <MenuRow
            compact
            title="Help & guides"
            icon="help"
            onPress={() => router.push('/help?guide=tailor-jobs')}
          />
          <MenuRow
            compact
            last
            title="Replay introduction"
            icon="eye"
            onPress={() => router.push('/onboarding')}
          />
        </MenuGroup>
      </View>
      <View style={{ gap: 8, marginTop: 8 }}>
        {!demo && (
          <MenuGroup compact>
            <MenuRow
              compact
              last
              title="Switch to customer view"
              icon="switchAccount"
              onPress={() => {
                switchRole();
                router.replace('/');
              }}
            />
          </MenuGroup>
        )}
        <SignOutRow />
      </View>
      {demo && <PreviewNote role="tailor" />}
    </Page>
  );
}
