import React, { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { router } from 'expo-router';
import { useAccountActions } from './accountActions';
import { MenuGroup, MenuRow } from './ProfileUI';
import { Sheet } from './Sheet';
import { useApp } from './state';
import { Button, Notice, Txt } from './ui';

export function SignOutRow() {
  const { demo } = useApp();
  const { signout } = useAccountActions();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const title = demo ? 'Exit sample preview' : 'Sign out';

  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await signout();
      setOpen(false);
      router.replace('/auth?entry=signin');
    } catch {
      setFailed(true);
      AccessibilityInfo.announceForAccessibility('Could not sign out. Try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <MenuGroup compact>
        <MenuRow
          compact
          last
          destructive={!demo}
          title={title}
          icon="signout"
          onPress={() => {
            setFailed(false);
            setOpen(true);
          }}
        />
      </MenuGroup>
      <Sheet
        open={open}
        title={demo ? 'Exit sample preview?' : 'Sign out of this device?'}
        onClose={() => setOpen(false)}
        dismissible={!busy}
      >
        <Txt muted variant="supporting">
          {demo
            ? 'You can reopen the sample workspace anytime.'
            : 'Your saved work stays in your account. Unsubmitted drafts on this device will be cleared.'}
        </Txt>
        {failed && <Notice error>Could not sign out. Check your connection and try again.</Notice>}
        {busy && (
          <Txt muted variant="supporting">
            {demo ? 'Exiting preview…' : 'Signing out…'}
          </Txt>
        )}
        <View style={{ gap: 10 }}>
          <Button tone={demo ? 'ink' : 'danger'} title={title} disabled={busy} onPress={confirm} />
          <Button
            secondary
            title={demo ? 'Stay in preview' : 'Stay signed in'}
            disabled={busy}
            onPress={() => setOpen(false)}
          />
        </View>
      </Sheet>
    </>
  );
}
