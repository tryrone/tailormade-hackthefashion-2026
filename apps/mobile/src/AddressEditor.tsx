import { submissionLoading } from './submissionLoading';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Switch, View } from 'react-native';
import { Sheet } from './Sheet';
import { PlacePreview } from './PlacePreview';
import type { PlaceLocation } from './AddressSearch';
import { useApp } from './state';
import { activity } from './activity';
import { AddressSearch } from './AddressSearch';
import {
  addressDetails,
  addressProblem,
  addressText,
  editAddress,
  selectPlace,
  type AddressDetails,
  type DeliveryAddress,
} from './addressModel';
import { loadAddresses, sampleAddresses, saveAddress } from './addresses';
import { TextLink } from './ProfileUI';
import { Button, Card, Field, Notice, Txt, light as c } from './ui';

// Mounted only while open: closing discards editor changes without touching the caller's address.
export function AddressEditor({
  initial,
  context = 'delivery',
  chooseSaved = false,
  onUse,
  onClose,
  onRemove,
}: {
  initial?: DeliveryAddress | AddressDetails;
  context?: 'delivery' | 'pickup' | 'request';
  chooseSaved?: boolean;
  onUse: (address: DeliveryAddress) => void;
  onClose: () => void;
  onRemove?: () => void;
}) {
  const { data, session, demo } = useApp();
  const [value, setValue] = useState(() =>
    addressDetails(
      initial || {
        recipient: data?.profile.name || '',
        phone:
          session?.user.phone ||
          data?.maker_settings?.find((m) => m.user_id === data.profile.id)?.phone ||
          '',
        label: context === 'pickup' ? 'Studio' : 'Home',
      },
    ),
  );
  const [stage, setStage] = useState<'saved' | 'search' | 'details'>(
    chooseSaved ? 'saved' : initial ? 'details' : 'search',
  );
  const [rows, setRows] = useState<DeliveryAddress[]>([]);
  const [loading, setLoading] = useState(chooseSaved);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<PlaceLocation>();
  const [save, setSave] = useState(false);
  const [moreDetails, setMoreDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const addresses = demo ? sampleAddresses : await loadAddresses();
      if (alive.current) setRows(addresses);
    } catch {
      if (alive.current)
        setLoadError('Could not load saved addresses. Retry or add an address below.');
    } finally {
      if (alive.current) setLoading(false);
    }
  };
  useEffect(() => {
    alive.current = true;
    if (chooseSaved) void load();
    return () => {
      alive.current = false;
    };
  }, []);
  const title = context === 'pickup' ? 'Pickup address' : 'Delivery address';
  const update = (key: keyof Omit<AddressDetails, 'location'>, text: string) => {
    setValue((a) => editAddress(a, key, text, !!preview));
    setError('');
  };
  const submit = async () => {
    if (inFlight.current) return;
    const problem = addressProblem(value);
    if (problem) {
      setError(problem);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const persist = context !== 'request' || save;
      if (persist && demo)
        throw new Error('Sample preview is read-only. Sign in to save addresses.');
      const id = persist
        ? await submissionLoading.run('Saving your address…', () =>
            activity.run(() =>
              saveAddress(
                value,
                initial && 'id' in initial && initial.id !== 'unsaved' ? initial.id : undefined,
              ),
            ),
          )
        : 'unsaved';
      if (alive.current) onUse({ ...value, id });
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error ? e.message : String((e as { message?: string })?.message || e),
        );
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  };
  return (
    <Sheet
      open
      title={title}
      onClose={onClose}
      dismissible={!busy}
      resetKey={stage}
      snapPoints={['80%']}
    >
      <View style={{ gap: 16 }}>
        {stage === 'saved' && (
          <>
            {loading && (
              <View accessibilityLiveRegion="polite">
                <Txt muted>Loading saved addresses…</Txt>
              </View>
            )}
            {!!loadError && (
              <>
                <Notice error>{loadError}</Notice>
                <TextLink title="Retry saved addresses" onPress={() => void load()} />
              </>
            )}
            {!loading && !loadError && !rows.length && (
              <Txt muted>No saved addresses yet. Add your first address below.</Txt>
            )}
            {rows.map((a) => (
              <Card key={a.id}>
                <Txt style={{ fontWeight: '600' }}>{a.label}</Txt>
                {a.location && !a.street ? (
                  <PlacePreview placeId={a.location.place_id} />
                ) : (
                  <Txt muted variant="supporting">
                    {addressText(a)}
                  </Txt>
                )}
                <Button
                  secondary
                  title={`Use ${a.label.toLowerCase()} address`}
                  onPress={() => onUse(a)}
                />
              </Card>
            ))}
            <Button title="Add address" onPress={() => setStage('search')} />
          </>
        )}
        {stage === 'search' && (
          <AddressSearch
            initialText={value.street}
            onSelect={(place) => {
              Keyboard.dismiss();
              setValue((a) => selectPlace(a, place));
              setPreview(place);
              setStage('details');
              setError('');
            }}
            onManual={(query) => {
              Keyboard.dismiss();
              setValue((a) => ({ ...a, street: query || a.street, location: null }));
              setPreview(undefined);
              setStage('details');
              setError('');
            }}
          />
        )}
        {stage === 'details' && (
          <>
            <Card>
              {value.location ? (
                <PlacePreview placeId={value.location.place_id} initial={preview} />
              ) : (
                <Txt muted variant="supporting">
                  Address entered manually
                </Txt>
              )}
              <TextLink
                title="Choose another address"
                onPress={() => {
                  setStage('search');
                  setError('');
                }}
              />
            </Card>
            {!value.location && (
              <>
                <Field
                  label="Street and building"
                  value={value.street}
                  onChangeText={(v) => update('street', v)}
                  maxLength={300}
                  autoComplete="street-address"
                />
                <Field
                  label="Area / city"
                  value={value.city}
                  onChangeText={(v) => update('city', v)}
                  maxLength={120}
                  placeholder="e.g. Yaba, Lagos"
                />
                <Txt style={{ fontWeight: '600', marginTop: 8 }}>Who should we contact?</Txt>
                <Field
                  label="Recipient name"
                  value={value.recipient}
                  onChangeText={(v) => update('recipient', v)}
                  maxLength={120}
                  autoComplete="name"
                />
                <Field
                  label="Phone number"
                  value={value.phone}
                  onChangeText={(v) => update('phone', v)}
                  maxLength={30}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  hint="Used to coordinate delivery or pickup. You can use another recipient’s details."
                />
                <TextLink
                  title={moreDetails ? 'Hide optional details' : 'Add optional details'}
                  onPress={() => setMoreDetails((value) => !value)}
                />
                {moreDetails && (
                  <>
                    <Field
                      label="Flat / unit (optional)"
                      value={value.unit}
                      onChangeText={(v) => update('unit', v)}
                      maxLength={120}
                      placeholder="e.g. Flat 3, second floor"
                    />
                    <Field
                      label="Landmark (optional)"
                      value={value.landmark}
                      onChangeText={(v) => update('landmark', v)}
                      maxLength={200}
                      placeholder="e.g. Opposite the estate gate"
                    />
                    <Field
                      label={
                        context === 'pickup'
                          ? 'Pickup instructions (optional)'
                          : 'Delivery instructions (optional)'
                      }
                      value={value.instructions}
                      onChangeText={(v) => update('instructions', v)}
                      maxLength={500}
                      multiline
                      placeholder="How can the courier find the entrance?"
                    />
                    {(context !== 'request' || save) && (
                      <Field
                        label="Address label"
                        value={value.label}
                        onChangeText={(v) => update('label', v)}
                        maxLength={40}
                        placeholder="Home, Work or Studio"
                      />
                    )}
                  </>
                )}
              </>
            )}
            {context === 'request' && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <Txt variant="supporting" style={{ flex: 1 }}>
                  Save for next time
                </Txt>
                <Switch
                  accessibilityLabel="Save for next time"
                  value={save}
                  onValueChange={setSave}
                  trackColor={{ false: c.line, true: c.accent }}
                />
              </View>
            )}
            {!!error && <Notice error>{error}</Notice>}
            {onRemove && <TextLink title="Remove address" onPress={onRemove} />}
          </>
        )}
      </View>
      {stage === 'details' && (
        <Button
          title={context === 'request' ? 'Use this address' : 'Save address'}
          disabled={busy}
          onPress={submit}
        />
      )}
    </Sheet>
  );
}
