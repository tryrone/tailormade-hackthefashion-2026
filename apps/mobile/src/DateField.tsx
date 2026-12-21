import React, { useContext, useEffect, useState } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, View } from 'react-native';
import { Calendar } from './Calendar';
import { Sheet, SheetContext } from './Sheet';
import { Button, Txt, light as c } from './ui';
import { Icon } from './Icon';
import { typeScale } from './typography';
import { localDate, parseDate, fullDate, relativeDate } from './dates';
export { localDate, parseDate } from './dates';
export function DateField({
  label,
  value,
  onChangeText,
  hint,
  minimum,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  hint?: string;
  minimum?: string;
}) {
  const insideSheet = useContext(SheetContext);
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(new Date()),
    [month, setMonth] = useState(new Date());
  const today = parseDate(localDate(new Date()))!;
  const proposed = parseDate(minimum || '');
  const min = proposed && proposed > today ? proposed : today;
  const selected = parseDate(value);
  // Do not present a second bottom-sheet modal from inside its parent's content.
  // The modal stack minimizes that parent, taking the price form out from under
  // the calendar. Keep this selection in the existing sheet instead.
  useEffect(() => {
    if (!insideSheet || !open || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [insideSheet, open]);
  function show() {
    if (open) return;
    Keyboard.dismiss();
    const initial = selected && selected >= min ? selected : min;
    setDraft(initial);
    setMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
    setOpen(true);
  }
  const picker = (
    <>
      <Calendar
        month={month}
        selected={draft}
        minimum={min}
        onMonth={setMonth}
        onSelect={setDraft}
      />
      <Button
        title="Confirm delivery date"
        onPress={() => {
          onChangeText(localDate(draft >= min ? draft : min));
          setOpen(false);
        }}
      />
      <Button secondary title="Cancel" onPress={() => setOpen(false)} />
    </>
  );
  return (
    <View style={{ gap: 7 }}>
      <Txt variant="supporting" style={{ fontWeight: '600' }}>
        {label}
      </Txt>
      {Platform.OS === 'web' ? (
        React.createElement('input', {
          type: 'date',
          'aria-label': label,
          value,
          min: localDate(min),
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChangeText(e.target.value),
          style: {
            width: '100%',
            boxSizing: 'border-box',
            minHeight: 50,
            padding: 13,
            borderRadius: 12,
            border: `1px solid ${c.line}`,
            background: c.surface,
            color: c.ink,
            fontFamily: 'DMSans_400Regular',
            ...typeScale.input,
            // Raw DOM styles use unitless numeric lineHeight, unlike React Native.
            lineHeight: `${typeScale.input.lineHeight}px`,
          },
        })
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${selected ? fullDate(value) : 'Choose a date'}`}
          accessibilityState={{ expanded: open }}
          onPress={show}
          style={{
            minHeight: 50,
            padding: 13,
            borderWidth: 1,
            borderColor: selected ? c.accent : c.line,
            borderRadius: 12,
            backgroundColor: c.surface,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <Txt variant="supporting" muted={!selected} style={{ flex: 1 }}>
            {selected ? fullDate(value) : 'Choose a date'}
          </Txt>
          <Icon name="calendar" size={20} color={c.muted} />
        </Pressable>
      )}
      {selected && (
        <Txt variant="supporting" muted>
          {Platform.OS === 'web'
            ? `${fullDate(value)} · ${relativeDate(value)}`
            : relativeDate(value)}
        </Txt>
      )}
      {hint && (
        <Txt variant="caption" muted>
          {hint}
        </Txt>
      )}
      {Platform.OS !== 'web' &&
        (insideSheet ? (
          open && (
            <View
              accessibilityLabel={`${label} calendar`}
              onAccessibilityEscape={() => setOpen(false)}
              style={{ gap: 16, paddingTop: 8 }}
            >
              {picker}
            </View>
          )
        ) : (
          <Sheet open={open} title={label} onClose={() => setOpen(false)}>
            {picker}
          </Sheet>
        ))}
    </View>
  );
}
