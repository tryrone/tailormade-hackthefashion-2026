import React, { useContext, useEffect, useId, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, TextInput, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { useApp } from './state';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { SheetContext } from './Sheet';
import { GoogleAttribution } from './GoogleAttribution';
import { TextLink } from './ProfileUI';
import { Button, Notice, Txt, light as c } from './ui';
import type { PlaceLocation } from './addressModel';
import { fonts, typeScale } from './typography';
import { placeFromDetails } from './placeDetails';
export type { PlaceLocation } from './addressModel';
type Prediction = {
  placeId: string;
  text: { text: string };
  structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } };
};

// A controlled Google Places input keeps suggestions in normal layout and gives web/native
// explicit accessible actions. Google credentials remain behind the authenticated proxy.
export function AddressSearch({
  onSelect,
  onManual,
  initialText = '',
}: {
  onSelect: (place: PlaceLocation) => void;
  onManual: (query: string) => void;
  initialText?: string;
}) {
  const { session, demo } = useApp();
  const inSheet = useContext(SheetContext);
  const Input = inSheet && Platform.OS !== 'web' ? BottomSheetTextInput : TextInput;
  // The server owns readiness. An explicit false remains a local emergency kill switch.
  const canCheck =
    !demo &&
    process.env.EXPO_PUBLIC_PLACES_ENABLED !== 'false' &&
    !!session?.access_token &&
    !!process.env.EXPO_PUBLIC_SUPABASE_URL;
  const [availability, setAvailability] = useState<'checking' | 'ready' | 'disabled' | 'error'>(
    'checking',
  );
  const [availabilityError, setAvailabilityError] = useState('');
  const enabled = canCheck && availability === 'ready';
  const [hasEdited, setHasEdited] = useState(false);
  const [query, setQuery] = useState(initialText);
  const [rows, setRows] = useState<Prediction[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState(-1);
  const [selecting, setSelecting] = useState(false);
  const listId = `address-results-${useId().replace(/:/g, '')}`;
  const token = useRef(Crypto.randomUUID());
  const detailRequest = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const latestQuery = useRef(query);
  latestQuery.current = query;
  const request = async (path: string, controller: AbortController, body?: object) => {
    const response = await fetch(
      `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/places/v1/${path}`,
      {
        method: body ? 'POST' : 'GET',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${session?.access_token || ''}`,
          apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
          'Content-Type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    if (response.status === 401)
      throw new Error('Your session has expired. Sign in again to search addresses.');
    if (response.status === 429)
      throw new Error('Too many address searches. Wait a minute, then try again.');
    if (!response.ok)
      throw new Error('Address search is unavailable. Retry or enter your address manually.');
    return response.json();
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      detailRequest.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!canCheck) {
      setAvailability('disabled');
      return;
    }
    const controller = new AbortController();
    let current = true;
    setAvailability('checking');
    setAvailabilityError('');
    const timeout = setTimeout(() => controller.abort(), 12000);
    void request('status', controller)
      .then((result) => {
        if (typeof result?.available !== 'boolean')
          throw new Error('Could not connect to address search. Please try again.');
        if (current) setAvailability(result.available ? 'ready' : 'disabled');
      })
      .catch((e) => {
        if (current) {
          setAvailability('error');
          setAvailabilityError(
            e instanceof Error && !controller.signal.aborted
              ? e.message
              : 'Could not connect to address search. Please try again.',
          );
        }
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      current = false;
      clearTimeout(timeout);
      controller.abort();
      detailRequest.current?.abort();
    };
  }, [canCheck, session?.access_token, retry]);
  useEffect(() => {
    if (!enabled || !hasEdited || query.trim().length < 3) {
      setRows([]);
      setActive(-1);
      setError('');
      setStatus('idle');
      return;
    }
    const controller = new AbortController();
    let current = true;
    setRows([]);
    setActive(-1);
    setError('');
    setStatus('loading');
    const timer = setTimeout(async () => {
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const result = await request('places:autocomplete', controller, {
          input: query,
          sessionToken: token.current,
        });
        if (!current) return;
        const predictions: Prediction[] = (result.suggestions || [])
          .map((s: { placePrediction?: Prediction }) => s.placePrediction)
          .filter((p: Prediction | undefined) => p?.placeId && p?.text?.text);
        setRows(predictions);
        setStatus('ready');
        AccessibilityInfo.announceForAccessibility(
          predictions.length
            ? `${predictions.length} address suggestions available.`
            : 'No address matches. Enter your address manually or try another search.',
        );
      } catch (e) {
        if (current) {
          setStatus('error');
          setError(
            e instanceof Error && !controller.signal.aborted
              ? e.message
              : 'Address search is unavailable. Retry or enter your address manually.',
          );
        }
      } finally {
        clearTimeout(timeout);
      }
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, retry, enabled, hasEdited, session?.access_token]);
  const choose = async (row: Prediction) => {
    if (detailRequest.current) return;
    const controller = new AbortController();
    detailRequest.current = controller;
    setSelecting(true);
    setError('');
    const typed = query;
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const detail = await request(
        `places/${encodeURIComponent(row.placeId)}?sessionToken=${encodeURIComponent(token.current)}`,
        controller,
      );
      if (controller.signal.aborted || latestQuery.current !== typed) return;
      const place = placeFromDetails(detail, row.placeId, row.structuredFormat?.mainText?.text);
      token.current = Crypto.randomUUID();
      onSelect(place);
    } catch (e) {
      if (mounted.current && latestQuery.current === typed)
        setError(
          e instanceof Error && !controller.signal.aborted
            ? e.message
            : 'Could not locate this address. Try again or enter it manually.',
        );
    } finally {
      clearTimeout(timeout);
      detailRequest.current = null;
      if (mounted.current) setSelecting(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      {enabled ? (
        <>
          <Input
            allowFontScaling
            maxFontSizeMultiplier={0}
            accessibilityLabel="Search address or place"
            accessibilityRole={Platform.OS === 'web' ? 'combobox' : 'search'}
            accessibilityState={{
              expanded: rows.length > 0,
              busy: status === 'loading' || selecting,
            }}
            {...(Platform.OS === 'web'
              ? {
                  'aria-controls': listId,
                  'aria-autocomplete': 'list' as const,
                  'aria-activedescendant': active >= 0 ? `${listId}-${active}` : undefined,
                }
              : {})}
            maxLength={200}
            value={query}
            onChangeText={(text) => {
              setHasEdited(true);
              setQuery(text);
            }}
            onSubmitEditing={() => {
              if (active < 0) setHasEdited(true);
            }}
            editable={!selecting}
            autoFocus
            autoCorrect={false}
            placeholder="Search a street, estate or place"
            placeholderTextColor={c.muted}
            onKeyPress={(e) => {
              const key = e.nativeEvent.key;
              if (key === 'ArrowDown' || key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) =>
                  rows.length
                    ? (i + (key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
                    : -1,
                );
              }
              if (key === 'Enter' && active >= 0 && rows[active]) {
                e.preventDefault();
                void choose(rows[active]);
              }
              if (key === 'Escape') {
                setRows([]);
                setActive(-1);
              }
            }}
            style={{
              minHeight: 52,
              padding: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.surface,
              color: c.text,
              ...typeScale.input,
              fontFamily: fonts.body,
            }}
          />
          <View accessibilityLiveRegion="polite">
            {status === 'loading' && (
              <Txt muted variant="supporting">
                Searching addresses…
              </Txt>
            )}
            {selecting && (
              <Txt muted variant="supporting">
                Finding that location…
              </Txt>
            )}
            {status === 'ready' && !rows.length && (
              <Txt muted variant="supporting">
                No matches. Try another part of the address or enter it manually.
              </Txt>
            )}
          </View>
          {!!rows.length && (
            <AddressResults id={listId}>
              {rows.map((row, index) => (
                <Pressable
                  key={row.placeId}
                  nativeID={`${listId}-${index}`}
                  role={Platform.OS === 'web' ? 'option' : undefined}
                  accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
                  accessibilityLabel={row.text.text}
                  accessibilityState={{ selected: index === active, disabled: selecting }}
                  disabled={selecting}
                  onPress={() => void choose(row)}
                  style={({ pressed }) => ({
                    minHeight: 64,
                    padding: 14,
                    gap: 4,
                    borderBottomWidth: index < rows.length - 1 ? 1 : 0,
                    borderColor: c.line,
                    backgroundColor: index === active ? c.soft : c.surface,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <Txt variant="supporting" style={{ fontWeight: '600' }}>
                    {row.structuredFormat?.mainText?.text || row.text.text}
                  </Txt>
                  {!!row.structuredFormat?.secondaryText?.text && (
                    <Txt muted variant="caption">
                      {row.structuredFormat.secondaryText.text}
                    </Txt>
                  )}
                </Pressable>
              ))}
            </AddressResults>
          )}
          <GoogleAttribution />
          {!!error && (
            <>
              <Notice error>{error}</Notice>
              <Button
                secondary
                title="Retry address search"
                onPress={() => {
                  setError('');
                  setRetry((n) => n + 1);
                }}
              />
            </>
          )}
        </>
      ) : (
        <>
          <Notice>
            {canCheck && availability === 'checking'
              ? 'Checking address search…'
              : demo
                ? 'Sample preview uses manual entry. Google search is available only in a configured, signed-in app.'
                : availability === 'error'
                  ? availabilityError
                  : 'Google Places search has not been enabled for this app yet. You can still add an address manually.'}
          </Notice>
          {canCheck && (availability === 'disabled' || availability === 'error') && (
            <Button secondary title="Retry address search" onPress={() => setRetry((n) => n + 1)} />
          )}
        </>
      )}
      <TextLink
        title="Enter address manually"
        onPress={() => {
          if (!selecting) onManual(query);
        }}
      />
    </View>
  );
}

// React Native’s role union omits listbox; use the actual HTML role on web.
function AddressResults({ id, children }: { id: string; children: React.ReactNode }) {
  const style = {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    overflow: 'hidden' as const,
  };
  return Platform.OS === 'web' ? (
    <div
      id={id}
      role="listbox"
      aria-label="Address suggestions"
      style={{ ...style, borderStyle: 'solid' }}
    >
      {children}
    </div>
  ) : (
    <View nativeID={id} style={style}>
      {children}
    </View>
  );
}
