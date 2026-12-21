import { ArtBanner, Shortcut, SectionHeading, EmptyArtwork } from './DesignSystem';
import { StyleLookArt } from './StyleLookArt';
import { useStylist } from './useStylist';
import { lookPresentation } from './stylistPresentation';
import { brandColors } from '@tailormade/core';
import { OrderCardOrigin } from './OrderMotion';
import React, { useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { draftAccess } from './drafts';
import { useApp } from './state';
import { View, Image, useWindowDimensions } from 'react-native';
import { MotionPressable as Pressable } from './MotionFeedback';
import { InspirationArt } from './InspirationArt';
import { router } from 'expo-router';
import type { Workspace } from '@tailormade/core';
import { customerNextAction } from './outfitFlow';
import { dateSummary } from './dates';
import { Icon } from './Icon';
import { fonts } from './typography';
import { HomeHeader } from './HomeHeader';
import { OutfitRow } from './OutfitUI';
import { Button, Card, Page, PreviewNote, Status, Txt, usePalette } from './ui';

const closedStatuses = ['delivered', 'cancelled', 'refunded'];

export function CustomerHome({ data, demo }: { data: Workspace; demo: boolean }) {
  const { draftScope, refresh, error } = useApp();
  const { workspace: style, refresh: refreshStyle, error: styleError } = useStylist();
  const { readDraft } = draftAccess(draftScope);
  const c = usePalette();
  const { fontScale } = useWindowDimensions();
  const [hasDraft, setHasDraft] = useState(false);
  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      setHasDraft(false);
      if (!demo)
        void readDraft<Record<string, unknown>>(`${data.profile.id}.request`).then((draft) => {
          if (active)
            setHasDraft(
              Boolean(draft && (draft.image || draft.submission || draft.created || draft.budget)),
            );
        });
      return () => {
        active = false;
      };
    }, [data.profile.id, demo, draftScope]),
  );
  const unread = data.notifications.filter((n) => !n.read_at).length;
  const active = data.orders
    .filter((o) => !closedStatuses.includes(o.status))
    .map((order) => {
      const recordedNext = customerNextAction(
        order,
        data.quotes.some((q) => q.order_id === order.id && q.status === 'published'),
        data.changes.some((change) => change.order_id === order.id && change.status === 'pending'),
        data.issues.some((issue) => issue.order_id === order.id && !issue.resolution),
      );
      const next =
        order.status === 'refund_pending'
          ? {
              title: 'Your refund is being processed',
              detail: 'Open your order for payment records and support.',
              target: 'help',
            }
          : order.status === 'cancel_requested'
            ? {
                title: 'Your cancellation is being reviewed',
                detail: 'Open your order for the latest updates or to message us.',
                target: 'help',
              }
            : recordedNext;
      return { order, next, attention: ['quote', 'changes', 'delivery'].includes(next.target) };
    })
    .sort(
      (a, b) =>
        Number(b.attention) - Number(a.attention) ||
        Date.parse(b.order.created_at) - Date.parse(a.order.created_at),
    );

  return (
    <Page
      editorial
      liquidRefresh={!demo}
      onRefresh={async () => {
        await Promise.all([refresh(), refreshStyle()]);
      }}
      refreshError={Boolean(error || styleError)}
    >
      <HomeHeader unread={unread} />
      <Txt
        variant="caption"
        muted
        style={{ fontSize: 11, lineHeight: 17, marginTop: 6, marginBottom: 8 }}
      >
        A GOOD DAY TO BE YOU, {(data.profile.name.trim().split(/\s+/)[0] || 'THERE').toUpperCase()}
      </Txt>
      <Txt
        accessibilityRole="header"
        variant="hero"
        style={{ fontFamily: fonts.brand, letterSpacing: -1 }}
      >
        What’s your next{'\n'}favourite look?
      </Txt>
      <ArtBanner
        title={'Saw it.\nLoved it.'}
        eyebrow="YOUR PERSONAL STYLIST"
        detail="Let’s make it yours."
        action="Start with a photo"
        onPress={() => router.push('/request')}
      />
      <View style={{ flexDirection: fontScale > 1.3 ? 'column' : 'row', gap: 12 }}>
        <Shortcut
          title="Find it for me"
          detail="Ready-made, curated"
          tone="mint"
          icon="search"
          onPress={() => router.push({ pathname: '/sourcing', params: { new: 'true' } })}
        />
        <Shortcut
          title="Have it made"
          detail="Crafted around you"
          tone="peach"
          icon="maker"
          onPress={() => router.push('/request')}
        />
      </View>
      {hasDraft && (
        <OutfitRow
          title="Continue my request"
          description="Continue with your saved details"
          onPress={() => router.push('/request')}
        />
      )}
      <SectionHeading
        title="Your latest outfit"
        action="View all orders"
        onPress={() => router.push('/orders')}
      />
      {active.slice(0, 2).map(({ order, next }) => (
        <OrderCardOrigin key={order.id} orderId={order.id}>
          {(open) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                active.length === 1 ? 'View outfit' : `View outfit: ${order.title}`
              }
              accessibilityHint={`${order.title}. ${next.title}`}
              onPress={open}
              style={({ pressed }) => ({
                padding: 14,
                marginBottom: 12,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: c.line,
                backgroundColor: c.surface,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View
                style={{
                  width: 64,
                  height: 86,
                  borderRadius: 14,
                  backgroundColor: c.soft,
                  overflow: 'hidden',
                }}
              >
                <StyleLookArt kind={order.garment} />
              </View>
              <View style={{ flex: 1, gap: 7 }}>
                <Txt variant="caption" muted>
                  {order.id.slice(0, 8).toUpperCase()}
                </Txt>
                <Txt variant="supporting" style={{ fontWeight: '700' }}>
                  {order.title}
                </Txt>
                <Status value={order.status} />
                <Txt variant="caption" muted>
                  {next.title}
                </Txt>
              </View>
              <Icon name="forward" size={18} color={c.ink} />
            </Pressable>
          )}
        </OrderCardOrigin>
      ))}
      {!active.length && (
        <EmptyArtwork
          title="A little room for something new."
          detail="Your first outfit adventure starts with a photo."
          action="Start with a photo"
          onPress={() => router.push('/request')}
        />
      )}
      <SectionHeading
        title="Fresh inspiration"
        action="Explore"
        onPress={() => router.push('/discover')}
      />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {style.looks.slice(0, 2).map((look) => {
          const p = lookPresentation(look);
          return (
            <Pressable
              key={look.id}
              accessibilityRole="button"
              accessibilityLabel={`View ${look.title}`}
              onPress={() => router.push({ pathname: '/look', params: { id: look.id } })}
              style={{ flex: 1, gap: 8 }}
            >
              <View
                style={{
                  height: 200,
                  borderRadius: 20,
                  backgroundColor: p.tone,
                  overflow: 'hidden',
                }}
              >
                {look.image_url ? (
                  <Image
                    source={{ uri: look.image_url }}
                    style={{ width: '100%', height: '100%' }}
                  />
                ) : (
                  <StyleLookArt kind={look.category} color={p.color} />
                )}
              </View>
              <Txt variant="caption" muted>
                {p.category}
              </Txt>
              <Txt variant="supporting" style={{ fontWeight: '700', fontSize: 13, lineHeight: 19 }}>
                {look.title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      {!style.looks.length && (
        <OutfitRow
          title="Explore inspiration"
          description="Your studio’s published collection"
          onPress={() => router.push('/discover')}
        />
      )}
      {demo && <PreviewNote role={data.role} />}
    </Page>
  );
}
