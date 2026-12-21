import { PlacePreview } from '../../src/PlacePreview';
import { AddressEditor } from '../../src/AddressEditor';
import { addressDetails, addressText, emptyAddress } from '../../src/addressModel';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { ArtBanner, CompactIdentity, TaskSection } from '../../src/DesignSystem';
import { StylistArt } from '../../src/StylistArt';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { policy } from '@tailormade/core';
import { Gate } from '../../src/Gate';
import { useApp } from '../../src/state';
import { client } from '../../src/client';
import { Sheet } from '../../src/Sheet';
import { useAccountActions } from '../../src/accountActions';
import { loadAddresses, sampleAddresses, type DeliveryAddress } from '../../src/addresses';
import { ProfileHeader, TextLink, MenuGroup, MenuRow } from '../../src/ProfileUI';
import {
  BackButton,
  Button,
  Choices,
  Card,
  Field,
  Heading,
  Notice,
  Page,
  PreviewNote,
  Status,
  Txt,
  useAction,
  light as c,
} from '../../src/ui';
const titles: Record<string, string> = {
  details: 'The essentials, kept close',
  addresses: 'Your address book',
  address: 'Address details',
  notifications: 'Just the updates you want',
  privacy: 'Your information. Your say.',
  policy: 'Privacy policy',
  policies: 'Fit & cancellations',
  maker: 'Become a maker',
};
export default function ProfilePage() {
  const { section, id } = useLocalSearchParams<{ section: string; id?: string }>(),
    { data, demo, session, command } = useApp(),
    action = useAction(),
    accounts = useAccountActions();
  const [gender, setGender] = useState('');
  useEffect(() => {
    setGender(data?.profile.gender || '');
  }, [data?.profile.gender]);
  const [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [reminders, setReminders] = useState(false),
    [confirm, setConfirm] = useState(''),
    [sheet, setSheet] = useState('');
  const [editorOpen, setEditorOpen] = useState(section === 'address');
  const [editingAddress, setEditingAddress] = useState<DeliveryAddress>();
  const [addresses, setAddresses] = useState<DeliveryAddress[]>([]),
    [address, setAddress] = useState(emptyAddress),
    [loading, setLoading] = useState(false),
    [loadError, setLoadError] = useState('');
  useEffect(() => {
    setName(data?.profile.name || '');
    setReminders(data?.profile.reminders || false);
  }, [data?.profile.name, data?.profile.reminders]);
  useEffect(() => {
    setEmail(session?.user.email || (demo ? 'alex@example.com' : ''));
  }, [session?.user.email, demo]);
  useFocusEffect(
    useCallback(() => {
      if (!data || !['addresses', 'address'].includes(section)) return;
      let active = true;
      setLoading(true);
      setLoadError('');
      setAddress({ ...emptyAddress, recipient: data.profile.name });
      setEditorOpen(section === 'address');
      setEditingAddress(undefined);
      void (async () => {
        try {
          const rows = demo
            ? sampleAddresses
            : section === 'addresses' || id
              ? await loadAddresses()
              : [];
          if (!active) return;
          setAddresses(rows);
          if (id) {
            const found = rows.find((a) => a.id === id);
            if (!found)
              throw new Error('This address is unavailable. Return to your address list.');
            setAddress(addressDetails(found));
          }
        } catch (e) {
          if (active)
            setLoadError(
              e instanceof Error ? e.message : String((e as { message?: string }).message || e),
            );
        } finally {
          if (active) setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, [section, id, demo, data?.profile.id]),
  );
  const guard = () => {
    if (demo)
      throw new Error('Sample preview is read-only. Connect Supabase and sign in to save changes.');
  };
  const intro = (a: string, b: string, copy?: string) => (
    <View style={{ marginBottom: 20 }}>
      {Boolean(copy) && (
        <Txt variant="caption" muted style={{ marginTop: 12 }}>
          {copy}
        </Txt>
      )}
    </View>
  );
  const message = action.message ? (
    <Notice error={action.failed} tone="success">
      {action.message}
    </Notice>
  ) : null;
  return (
    <Gate>
      <Page editorial>
        {!(editorOpen && (section === 'address' || section === 'addresses')) && (
          <ProfileHeader
            title={
              section === 'addresses' && data?.role === 'tailor'
                ? 'Pickup addresses'
                : titles[section] || 'Account'
            }
          />
        )}
        {section === 'details' && (
          <>
            {intro('A little', 'about you.', 'Your details, in one familiar place.')}
            <CompactIdentity name={name || 'Your profile'} email={email} />
            <TaskSection title="Contact details">
              <Choices
                label="Gender"
                value={gender}
                options={['male', 'female']}
                onChange={setGender}
              />
              <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" />
              <Field
                label="Email address"
                value={email}
                onChangeText={setEmail}
                autoComplete="email"
                autoCapitalize="none"
                keyboardType="email-address"
              />
              <Notice>
                Email changes require verification. Your current address stays active until you
                confirm.
              </Notice>
              {message}
              <Button
                title="Save personal details"
                onPress={() =>
                  action.run(
                    async () => {
                      guard();
                      if (name.trim().length < 2) throw new Error('Enter your full name.');
                      if (!/^\S+@\S+\.\S+$/.test(email.trim()))
                        throw new Error('Enter a valid email address.');
                      await command('profile', {
                        name: name.trim(),
                        gender,
                        body_form: gender === 'female' ? 'feminine' : 'masculine',
                        reminders: data?.profile.reminders || false,
                      });
                      if (email.trim() !== session?.user.email) {
                        const { error } = await client.auth.updateUser(
                          { email: email.trim() },
                          { emailRedirectTo: undefined },
                        );
                        if (error) throw error;
                      }
                    },
                    email.trim() !== session?.user.email
                      ? 'Name saved. Check your email to confirm the address change.'
                      : 'Personal details saved.',
                    'Saving your details…',
                  )
                }
              />
            </TaskSection>
          </>
        )}
        {section === 'addresses' && (
          <>
            {intro('Made for you.', 'Sent to you.', 'Review delivery details before each order.')}
            <View style={{ gap: 16 }}>
              {loading && (
                <Txt muted variant="caption">
                  Loading your addresses…
                </Txt>
              )}
              {Boolean(loadError) && <Notice error>{loadError}</Notice>}
              {!loading && !loadError && addresses.length === 0 && (
                <Card>
                  <Txt variant="body" style={{ fontWeight: '600' }}>
                    Your first {data?.role === 'tailor' ? 'pickup' : 'delivery'} address
                  </Txt>
                  <Txt variant="caption" muted>
                    Add an address to reuse it when you request an outfit.
                  </Txt>
                </Card>
              )}
              {addresses.map((a) => (
                <Card key={a.id}>
                  <Txt variant="body" style={{ fontWeight: '600' }}>
                    {a.label}
                  </Txt>
                  {a.location && !a.street ? (
                    <PlacePreview placeId={a.location.place_id} />
                  ) : (
                    <Txt variant="caption" muted>
                      {addressText(a)}
                    </Txt>
                  )}
                  <TextLink
                    title={`Edit ${a.label.toLowerCase()} address`}
                    onPress={() => {
                      setEditingAddress(a);
                      setEditorOpen(true);
                    }}
                  />
                </Card>
              ))}
              <Button
                secondary
                title="Add an address"
                onPress={() => {
                  setEditingAddress(undefined);
                  setEditorOpen(true);
                }}
              />
              <Notice>
                Delivery availability and charges are confirmed with your quote. Changing a saved
                address does not change existing orders.
              </Notice>
            </View>
          </>
        )}
        {section === 'addresses' && editorOpen && (
          <AddressEditor
            initial={editingAddress}
            onRemove={
              editingAddress
                ? () => {
                    setEditorOpen(false);
                    setSheet('remove');
                  }
                : undefined
            }
            context={data?.role === 'tailor' ? 'pickup' : 'delivery'}
            onClose={() => setEditorOpen(false)}
            onUse={() => {
              setEditorOpen(false);
              void (demo ? Promise.resolve(sampleAddresses) : loadAddresses())
                .then(setAddresses)
                .catch(() =>
                  setLoadError('Could not refresh your addresses. Reopen this page to retry.'),
                );
            }}
          />
        )}
        {section === 'address' && (
          <View style={{ gap: 16 }}>
            {loading && <Txt muted>Loading address…</Txt>}
            {!!loadError && <Notice error>{loadError}</Notice>}
            {!loading && !loadError && (
              <>
                {!editorOpen && (
                  <Button title="Edit address details" onPress={() => setEditorOpen(true)} />
                )}
                {editorOpen && (
                  <AddressEditor
                    initial={id ? { ...address, id } : undefined}
                    context={data?.role === 'tailor' ? 'pickup' : 'delivery'}
                    onUse={() =>
                      router.canGoBack() ? router.back() : router.replace('/profile/addresses')
                    }
                    onClose={() =>
                      router.canGoBack() ? router.back() : router.replace('/profile/addresses')
                    }
                    onRemove={
                      id
                        ? () => {
                            setEditorOpen(false);
                            setSheet('remove');
                          }
                        : undefined
                    }
                  />
                )}
              </>
            )}
          </View>
        )}
        {section === 'notifications' && (
          <>
            {intro('In the loop.', 'On your terms.', 'Important updates always remain in the app.')}
            <View style={{ gap: 16 }}>
              <Card>
                <Txt variant="supporting" style={{ fontWeight: '600' }}>
                  Order updates
                </Txt>
                <Txt variant="caption" muted>
                  Quotes, approvals, production and delivery updates are always available in your
                  inbox.
                </Txt>
                <TextLink title="View updates" onPress={() => router.push('/notifications')} />
                <View style={{ height: 1, backgroundColor: c.line }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={{ flex: 1 }}>
                    <Txt variant="supporting" style={{ fontWeight: '600' }}>
                      Measurement check-ins
                    </Txt>
                    <Txt variant="caption" muted>
                      An optional reminder every three months.
                    </Txt>
                  </View>
                  <Switch
                    accessibilityLabel="Three-month measurement reminders"
                    value={reminders}
                    onValueChange={setReminders}
                    trackColor={{ false: '#B9B4AA', true: c.accent }}
                  />
                </View>
              </Card>
              <Button
                title="Save preferences"
                onPress={() =>
                  action.run(
                    () => command('profile', { name: data?.profile.name || '', reminders }),
                    'Preferences saved.',
                    'Saving your preferences…',
                  )
                }
              />
              <Button
                secondary
                title="Enable device notifications"
                onPress={() => action.run(accounts.enablePush, 'Device notifications enabled.')}
              />
              {Platform.OS !== 'web' && !demo && (
                <Button
                  secondary
                  title="Turn off device notifications"
                  onPress={() =>
                    action.run(accounts.disablePush, 'Device notifications turned off.')
                  }
                />
              )}
              <Txt variant="caption" muted>
                Permission is optional. You can change it in your device settings. Turning off
                notifications never changes an order.
              </Txt>
              {message}
            </View>
          </>
        )}
        {section === 'privacy' && (
          <>
            {intro(
              'Your details.',
              'Your business.',
              'Measurements, reference images and messages stay private.',
            )}
            <ArtBanner
              pose="fit"
              tone="mint"
              title="A little trust goes a long way."
              detail="Your contact details, measurements and references deserve care."
            />
            <View style={{ gap: 16 }}>
              <Card>
                <Txt variant="supporting" style={{ fontWeight: '600' }}>
                  Who can see my information?
                </Txt>
                <Txt variant="caption" muted>
                  Only you and authorised operators. Assigned makers receive only what they need for
                  your order.
                </Txt>
                <Txt variant="supporting" style={{ fontWeight: '600' }}>
                  What happens to my records?
                </Txt>
                <Txt variant="caption" muted>
                  Active orders and legal obligations may require some records to be kept.
                </Txt>
              </Card>
              <MenuGroup>
                <MenuRow
                  title="Read the privacy policy"
                  icon="shield"
                  onPress={() => router.push('/profile/policy')}
                />
              </MenuGroup>
              <Txt variant="supporting" style={{ color: c.danger, fontWeight: '600' }}>
                Request account deletion
              </Txt>
              <Txt variant="caption" muted>
                We’ll review outstanding orders and explain any records that must be retained.
              </Txt>
              <Button
                secondary
                title="Review deletion request"
                onPress={() => {
                  setConfirm('');
                  setSheet('delete');
                }}
              />
              {data?.deletions.map((d) => (
                <Status key={d.id} value={`Deletion request: ${d.status}`} />
              ))}
            </View>
          </>
        )}
        {section === 'policy' && (
          <>
            {intro('A private', 'personal atelier.')}
            <Card>
              <Txt variant="supporting" style={{ fontWeight: '600' }}>
                Your information
              </Txt>
              <Txt variant="supporting" muted>
                {policy.privacy}
              </Txt>
              <Txt variant="supporting" style={{ fontWeight: '600' }}>
                Your images and messages
              </Txt>
              <Txt variant="supporting" muted>
                No public gallery or marketing reuse is included.
              </Txt>
              <Txt variant="supporting" style={{ fontWeight: '600' }}>
                Retention and deletion
              </Txt>
              <Txt variant="supporting" muted>
                Requests are reviewed against outstanding orders and legal obligations. Final
                retention periods and full legal wording must be reviewed before launch.
              </Txt>
            </Card>
          </>
        )}
        {section === 'policies' && (
          <>
            {intro('Made with care.', 'Handled fairly.')}
            <View style={{ gap: 16 }}>
              <Card>
                <Txt variant="body" style={{ fontWeight: '600' }}>
                  Cancellations
                </Txt>
                <Txt variant="supporting" muted>
                  {policy.cancellation}
                </Txt>
              </Card>
              <Card>
                <Txt variant="body" style={{ fontWeight: '600' }}>
                  Something isn’t right?
                </Txt>
                <Txt variant="supporting" muted>
                  {policy.fit}
                </Txt>
                <Txt variant="caption" muted>
                  Report problems within seven days where possible. This does not limit your
                  statutory rights.
                </Txt>
              </Card>
            </View>
          </>
        )}
        {section === 'maker' && (
          <>
            {intro(
              'Your craft.',
              'Our next chapter.',
              'Join a small, carefully assessed network of makers.',
            )}
            <View
              style={{ height: 190, borderRadius: 24, marginBottom: 18, backgroundColor: c.mint }}
            >
              <StylistArt pose="maker" decorative />
            </View>
            <View style={{ gap: 16 }}>
              <Card>
                <Txt variant="body" style={{ fontWeight: '600' }}>
                  Craft comes first
                </Txt>
                <Txt variant="caption" muted>
                  Paid sample assessments, finishing checks and reliable production times help us
                  find the right fit.
                </Txt>
                <Status value={data?.profile.maker_status || 'none'} />
              </Card>
              <Button
                title={
                  data?.profile.maker_status === 'approved'
                    ? 'Maker account approved'
                    : data?.profile.maker_status === 'pending'
                      ? 'Application under review'
                      : 'Tailor onboarding information'
                }
                disabled={['approved', 'pending'].includes(data?.profile.maker_status || '')}
                onPress={() => setSheet('maker')}
              />
              <Txt variant="caption" muted>
                Tailors are onboarded through the back office. An operator must approve your
                account.
              </Txt>
            </View>
          </>
        )}
        {!titles[section] && (
          <>
            <Heading>Page unavailable.</Heading>
            <BackButton
              showLabel
              label="Back to account"
              onPress={() => router.replace('/account')}
            />
          </>
        )}
        {demo && <PreviewNote role={data?.role || 'customer'} />}
        <Sheet
          open={!!sheet}
          title={
            sheet === 'delete'
              ? 'Before you leave'
              : sheet === 'remove'
                ? 'Remove this address?'
                : 'Ready to make?'
          }
          onClose={() => setSheet('')}
        >
          {sheet === 'delete' && (
            <>
              <Txt variant="supporting" muted>
                Outstanding orders and legal obligations may require some records to be kept.
                Support will review your request.
              </Txt>
              <Field
                label="Type DELETE to request account deletion"
                value={confirm}
                onChangeText={setConfirm}
                autoCapitalize="characters"
              />
              {message}
              <Button
                secondary
                title="Request account deletion"
                disabled={confirm !== 'DELETE'}
                onPress={() =>
                  action.run(
                    () => command('delete_account'),
                    'Deletion requested. Support will review outstanding orders and retention obligations before removing data.',
                  )
                }
              />
              <Button title="Keep my account" onPress={() => setSheet('')} />
            </>
          )}
          {sheet === 'maker' && (
            <Txt variant="supporting" muted>
              Tailors are invited and onboarded by TailorMade operations. Contact support to discuss
              working with us.
            </Txt>
          )}
          {sheet === 'remove' && (
            <>
              <Txt variant="supporting" muted>
                Existing orders keep their original delivery address.
              </Txt>
              {message}
              <Button
                title="Remove address"
                onPress={() =>
                  action.run(
                    async () => {
                      guard();
                      const addressId = section === 'addresses' ? editingAddress?.id : id;
                      if (!addressId) throw new Error('Choose an address to remove.');
                      const { error } = await client.rpc('remove_address', {
                        address_id: addressId,
                      });
                      if (error) throw error;
                      setSheet('');
                      if (section === 'addresses') {
                        setAddresses((rows) => rows.filter((row) => row.id !== addressId));
                        setEditingAddress(undefined);
                      } else router.back();
                    },
                    'Address removed.',
                    'Removing address…',
                  )
                }
              />
              <Button secondary title="Keep address" onPress={() => setSheet('')} />
            </>
          )}
        </Sheet>
      </Page>
    </Gate>
  );
}
