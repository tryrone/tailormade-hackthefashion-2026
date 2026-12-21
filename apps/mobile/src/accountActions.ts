import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { client } from './client';
import { useApp } from './state';

const pushTokenKey = 'tailormade-push-token';

export function useAccountActions() {
  const { demo, session, command, exit } = useApp();
  async function disablePush() {
    if (Platform.OS === 'web' || demo) return;
    const token = await SecureStore.getItemAsync(pushTokenKey);
    if (!token) return;
    await command('remove_push', { token });
    await SecureStore.deleteItemAsync(pushTokenKey);
  }
  return {
    enablePush: async () => {
      if (demo) throw new Error('Connect an account before enabling notifications.');
      if (Platform.OS === 'web' || !Device.isDevice)
        throw new Error(
          'Push notifications require a physical Android or iPhone device and a development build.',
        );
      const projectId =
        process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? Constants.expoConfig?.extra?.eas?.projectId;
      if (!projectId) throw new Error('Configure the EAS project ID in this build first.');
      if (Platform.OS === 'android')
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Order updates',
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      const existing = await Notifications.getPermissionsAsync();
      const permission = existing.granted
        ? existing
        : await Notifications.requestPermissionsAsync();
      if (!permission.granted)
        throw new Error('Allow notifications in your device settings, then try again.');
      const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
      const previous = await SecureStore.getItemAsync(pushTokenKey);
      const { data } = await client.auth.getSession();
      if (!session || data.session?.user.id !== session.user.id)
        throw new Error('Sign in again to enable notifications.');
      if (previous && previous !== token) await command('remove_push', { token: previous });
      await SecureStore.setItemAsync(pushTokenKey, token);
      await command('push_token', { token });
    },
    disablePush,
    signout: async () => {
      await disablePush();
      await exit();
    },
  };
}
