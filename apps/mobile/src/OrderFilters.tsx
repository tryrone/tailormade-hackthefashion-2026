import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ReduceMotion,
} from 'react-native-reanimated';
import { Txt, light as c } from './ui';
import type { Order } from '@tailormade/core';
export const orderFilters = ['All', 'Action needed', 'In progress', 'Completed'] as const;
export type OrderFilter = (typeof orderFilters)[number];
export function matchesOrderFilter(o: Order, f: OrderFilter) {
  return (
    f === 'All' ||
    (f === 'Action needed' && ['assigned', 'paid'].includes(o.status)) ||
    (f === 'In progress' &&
      [
        'quoted',
        'awaiting_payment',
        'in_production',
        'quality_check',
        'ready',
        'dispatched',
      ].includes(o.status)) ||
    (f === 'Completed' && o.status === 'delivered')
  );
}
export function OrderFilters({
  value,
  onChange,
  orders,
  wrap = false,
}: {
  value: OrderFilter;
  onChange: (v: OrderFilter) => void;
  orders: Order[];
  wrap?: boolean;
}) {
  const scroller = useRef<ScrollView>(null);
  const { fontScale } = useWindowDimensions();
  const index = orderFilters.indexOf(value);
  const factor = Math.max(1, fontScale);
  const widths = [88, 160, 146, 146].map((w) => w * factor);
  const offset = widths.slice(0, index).reduce((a, b) => a + b, 0);
  const itemWidth = widths[index];
  const x = useSharedValue(offset),
    indicatorWidth = useSharedValue(itemWidth);
  useEffect(() => {
    scroller.current?.scrollTo({ x: Math.max(0, offset - 24), animated: false });
    x.value = withTiming(offset, { duration: 350, reduceMotion: ReduceMotion.System });
    indicatorWidth.value = withTiming(itemWidth, {
      duration: 350,
      reduceMotion: ReduceMotion.System,
    });
  }, [offset, itemWidth, x, indicatorWidth]);
  const style = useAnimatedStyle(() => ({
    width: indicatorWidth.value,
    transform: [{ translateX: x.value }],
  }));
  if (wrap) {
    return (
      <View
        accessibilityLabel="Order filters"
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}
      >
        {orderFilters.map((filter) => {
          const selected = value === filter;
          const count = orders.filter((order) => matchesOrderFilter(order, filter)).length;
          return (
            <Pressable
              key={filter}
              accessibilityRole="radio"
              accessibilityLabel={`Order filter: ${filter}`}
              accessibilityHint={`${count} ${count === 1 ? 'job' : 'jobs'}`}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(filter)}
              style={({ pressed }) => ({
                minHeight: 44,
                justifyContent: 'center',
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: selected ? c.ink : c.line,
                backgroundColor: selected ? c.ink : c.surface,
                opacity: pressed ? 0.75 : 1,
                maxWidth: '100%',
              })}
            >
              <Txt
                variant="caption"
                style={{ color: selected ? c.bg : c.ink, fontWeight: selected ? '700' : '500' }}
              >
                {filter} · {count}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: 20, marginBottom: 16, borderRadius: 15, backgroundColor: c.soft }}
    >
      <View
        accessibilityLabel="Order filters"
        style={{ flexDirection: 'row', padding: 4, borderRadius: 15, backgroundColor: c.soft }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: 4,
              top: 4,
              bottom: 4,
              width: itemWidth,
              borderRadius: 11,
              backgroundColor: c.surface,
            },
            style,
          ]}
        />
        {orderFilters.map((f) => (
          <Pressable
            key={f}
            accessibilityRole="radio"
            accessibilityLabel={`Order filter: ${f}`}
            accessibilityState={{ checked: value === f }}
            onPress={() => onChange(f)}
            style={{
              width: widths[orderFilters.indexOf(f)],
              minHeight: 48,
              flexDirection: 'row',
              paddingHorizontal: 3,
              paddingVertical: 7,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <Txt
              variant="caption"
              style={{ fontWeight: value === f ? '600' : '400', textAlign: 'center' }}
            >
              {f}
            </Txt>
            <View
              style={{
                minWidth: 26,
                minHeight: 26,
                borderRadius: 99,
                paddingHorizontal: 6,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: value === f ? c.ink : '#E0DCD3',
              }}
            >
              <Txt
                variant="caption"
                style={{ color: value === f ? c.bg : c.ink, fontWeight: '600' }}
              >
                {orders.filter((o) => matchesOrderFilter(o, f)).length}
              </Txt>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
