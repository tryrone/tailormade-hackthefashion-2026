import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, View } from 'react-native';
import * as Updates from 'expo-updates';
import { activity } from './activity';
import { flushDrafts } from './drafts';
import { Button, Txt } from './ui';
export function UpdateBanner() {
  const { isUpdatePending } = Updates.useUpdates();
  const busy = useSyncExternalStore(activity.subscribe, activity.getSnapshot, () => 0);
  const [ready, setReady] = useState(false),
    [hidden, setHidden] = useState(false),
    [restarting, setRestarting] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (Platform.OS === 'web' || !Updates.isEnabled) return;
    let disposed = false,
      checking = false,
      lastCheck = 0;
    const check = async () => {
      if (checking || Date.now() - lastCheck < 15 * 60000) return;
      checking = true;
      lastCheck = Date.now();
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) {
          const fetched = await Updates.fetchUpdateAsync();
          if (!disposed && fetched.isNew) {
            setReady(true);
            setHidden(false);
          }
        }
      } catch {
        /* Offline startup and the current working bundle remain usable. */
      } finally {
        checking = false;
      }
    };

    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      disposed = true;
      sub.remove();
    };
  }, []);
  if ((!ready && !isUpdatePending) || hidden) return null;
  return (
    <View accessibilityRole="alert" style={{ padding: 12, backgroundColor: '#eceee5', gap: 8 }}>
      <Txt variant="supporting">Update ready</Txt>
      <Txt variant="caption">
        {busy
          ? 'Finish your current action before restarting.'
          : 'Restart to apply the downloaded update.'}
      </Txt>
      {!!error && <Txt variant="caption">{error}</Txt>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          title="Restart"
          disabled={busy > 0 || restarting}
          onPress={async () => {
            if (activity.getSnapshot() > 0) return;
            setRestarting(true);
            setError('');
            try {
              await flushDrafts();
              if (activity.getSnapshot() > 0) return;
              await Updates.reloadAsync();
            } catch {
              setError('Could not restart safely. Please try again.');
            } finally {
              setRestarting(false);
            }
          }}
        />
        <Button title="Later" secondary disabled={restarting} onPress={() => setHidden(true)} />
      </View>
    </View>
  );
}
