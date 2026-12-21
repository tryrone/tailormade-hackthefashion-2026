import React from 'react';
import { Pressable, View } from 'react-native';
import { Txt, light as c } from './ui';
import { Icon } from './Icon';
import { localDate, fullDate } from './dates';

export function Calendar({
  month,
  selected,
  minimum,
  onMonth,
  onSelect,
}: {
  month: Date;
  selected: Date;
  minimum: Date;
  onMonth: (date: Date) => void;
  onSelect: (date: Date) => void;
}) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const previous = new Date(month.getFullYear(), month.getMonth() - 1, 1);
  const canGoBack =
    localDate(new Date(month.getFullYear(), month.getMonth(), 0)) >= localDate(minimum);
  const today = localDate(new Date());
  return (
    <View style={{ gap: 12 }}>
      <View style={{ backgroundColor: '#F4E7DF', borderRadius: 16, padding: 14, gap: 3 }}>
        <Txt variant="caption" style={{ color: c.accent, letterSpacing: 1.2, fontWeight: '600' }}>
          YOUR SELECTED DATE
        </Txt>
        <Txt variant="section" serif>
          {fullDate(localDate(selected))}
        </Txt>
      </View>
      <View
        style={{
          borderRadius: 18,
          borderWidth: 1,
          borderColor: c.line,
          backgroundColor: c.surface,
          padding: 10,
          gap: 8,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingLeft: 6,
          }}
        >
          <Txt variant="body" style={{ fontWeight: '600', flexShrink: 1 }}>
            {first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
          </Txt>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['back', 'next'] as const).map((direction) => (
              <Pressable
                key={direction}
                accessibilityRole="button"
                accessibilityLabel={direction === 'back' ? 'Previous month' : 'Next month'}
                disabled={direction === 'back' && !canGoBack}
                accessibilityState={{ disabled: direction === 'back' && !canGoBack }}
                onPress={() =>
                  onMonth(
                    direction === 'back'
                      ? previous
                      : new Date(month.getFullYear(), month.getMonth() + 1, 1),
                  )
                }
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: c.soft,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: direction === 'back' && !canGoBack ? 0.35 : 1,
                }}
              >
                <Icon name={direction} color={c.ink} size={18} />
              </Pressable>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => (
            <View key={i} style={{ width: '14.2857%', alignItems: 'center' }}>
              <Txt variant="caption" muted>
                {day}
              </Txt>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, i) => {
            const day = i - offset + 1;
            if (day < 1 || day > count)
              return <View key={i} style={{ width: '14.2857%', height: 44 }} />;
            const date = new Date(month.getFullYear(), month.getMonth(), day);
            const key = localDate(date),
              active = key === localDate(selected),
              disabled = key < localDate(minimum);
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={fullDate(key)}
                accessibilityState={{ selected: active, disabled }}
                disabled={disabled}
                onPress={() => onSelect(date)}
                style={{
                  width: '14.2857%',
                  height: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? c.accent : 'transparent',
                    borderWidth: 1,
                    borderColor: key === today && !active ? c.accent : 'transparent',
                  }}
                >
                  <Txt
                    variant="supporting"
                    style={{
                      color: active ? c.surface : disabled ? '#C4C0B9' : c.ink,
                      fontWeight: active ? '700' : '400',
                    }}
                  >
                    {day}
                  </Txt>
                </View>
              </Pressable>
            );
          })}
        </View>
        <Txt variant="caption" muted style={{ paddingHorizontal: 6 }}>
          Outlined date is today · Past dates are unavailable
        </Txt>
      </View>
    </View>
  );
}
