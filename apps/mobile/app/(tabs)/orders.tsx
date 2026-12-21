import { ScreenHeading, EmptyArtwork } from '../../src/DesignSystem';
import { StyleLookArt } from '../../src/StyleLookArt';
import { OrderCardOrigin } from '../../src/OrderMotion';
import { MakerOrders } from '../../src/MakerScreens';
import React, { useState } from 'react';
import { MotionPressable } from '../../src/MotionFeedback';
import { View } from 'react-native';
import { ProfileHeader } from '../../src/ProfileUI';
import { router } from 'expo-router';
import { money } from '@tailormade/core';
import { Gate } from '../../src/Gate';
import { useApp } from '../../src/state';
import { Button, Card, Eyebrow, PageTitle, Page, Status, Txt, light as c } from '../../src/ui';
export default function Orders() {
  const { data, demo, refresh, error, loadMore, hasMore } = useApp();
  const [filter, setFilter] = useState<'active' | 'past'>('active');
  const past = new Set(['delivered', 'cancelled', 'refunded']);
  const orders =
    data?.orders.filter((order) => past.has(order.status) === (filter === 'past')) || [];
  if (data?.role === 'tailor')
    return (
      <Gate>
        <MakerOrders />
      </Gate>
    );
  return (
    <Gate>
      <Page editorial liquidRefresh={!demo} onRefresh={refresh} refreshError={Boolean(error)}>
        <ProfileHeader />
        <View style={{ gap: 14 }}>
          <ScreenHeading
            title="Your looks, in the making"
            eyebrow="Your outfits"
            subtitle="One place for every little next step."
          />
          {data?.role === 'customer' && (
            <Button title="Request a new outfit" onPress={() => router.push('/request')} />
          )}
          <Txt muted variant="caption">
            Open an outfit to review its specification, messages, and progress.
          </Txt>
          <View
            accessibilityRole="tablist"
            style={{
              flexDirection: 'row',
              backgroundColor: c.soft,
              borderRadius: 14,
              padding: 4,
              gap: 4,
            }}
          >
            {(['active', 'past'] as const).map((value) => (
              <MotionPressable
                key={value}
                accessibilityRole="tab"
                accessibilityState={{ selected: filter === value }}
                onPress={() => setFilter(value)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 11,
                  backgroundColor: filter === value ? c.surface : 'transparent',
                }}
              >
                <Txt variant="supporting" style={{ fontWeight: '600' }}>
                  {value === 'active' ? 'Active' : 'Past'}
                </Txt>
              </MotionPressable>
            ))}
          </View>
          {orders.map((order) => (
            <OrderCardOrigin key={order.id} orderId={order.id}>
              {(open) => (
                <Card>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                    <View
                      style={{
                        width: 80,
                        height: 108,
                        borderRadius: 16,
                        overflow: 'hidden',
                        backgroundColor: c.soft,
                      }}
                    >
                      <StyleLookArt
                        kind={
                          order.garment === 'dress'
                            ? 'dress'
                            : order.garment === 'trousers'
                              ? 'trousers'
                              : 'shirt'
                        }
                      />
                    </View>
                    <View style={{ flex: 1, gap: 7 }}>
                      <Txt variant="caption" muted>
                        #{order.id.slice(-6).toUpperCase()}
                      </Txt>
                      <Txt variant="supporting" style={{ fontWeight: '700' }}>
                        {order.title}
                      </Txt>
                      <Status value={order.status} />
                      <Txt muted variant="caption">
                        {order.fit} fit · {money(order.budget_kobo)} budget
                      </Txt>
                    </View>
                  </View>
                  <Button secondary title={`Open ${order.title}`} onPress={open} />
                </Card>
              )}
            </OrderCardOrigin>
          ))}
          {hasMore && <Button secondary title="Load more orders" onPress={() => void loadMore()} />}
          {!orders.length && (
            <Card>
              <Txt>{filter === 'past' ? 'No past orders yet.' : 'No active orders yet.'}</Txt>
              <Txt muted variant="caption">
                New requests and assigned work will appear here.
              </Txt>
            </Card>
          )}
        </View>
      </Page>
    </Gate>
  );
}
