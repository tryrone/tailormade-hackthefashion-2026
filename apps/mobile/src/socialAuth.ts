import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { client, configured } from './client';
WebBrowser.maybeCompleteAuthSession();
export type SocialProvider = 'google' | 'apple';
let active = false;
let lastCode = '';
let lastExchange: Promise<void> | null = null;
export function completeSocialAuth(url: string) {
  const parsed = new URL(url);
  const code = parsed.searchParams.get('code');
  if (parsed.searchParams.has('error'))
    return Promise.reject(
      new Error(
        parsed.searchParams.get('error') === 'access_denied'
          ? 'Sign-in was cancelled. Your form details are still here.'
          : 'Social sign-in could not be completed. Please try again.',
      ),
    );
  if (!code)
    return Promise.reject(
      new Error('This sign-in link is incomplete. Please start sign-in again.'),
    );
  if (code === lastCode && lastExchange) return lastExchange;
  lastCode = code;
  lastExchange = (async () => {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error || !data.session)
      throw new Error(
        'This sign-in link has expired or could not be verified. Please start sign-in again.',
      );
    if (Platform.OS === 'web') sessionStorage.removeItem('tailormade.auth-draft');
  })();
  return lastExchange;
}
export async function signInSocial(
  provider: SocialProvider,
): Promise<'success' | 'cancelled' | 'redirecting'> {
  if (!configured)
    throw new Error(
      `${provider === 'google' ? 'Google' : 'Apple'} sign-in is not connected in this build. Account services and the provider must be configured first.`,
    );
  if (active) return 'cancelled';
  if (Platform.OS !== 'web' && Constants.executionEnvironment === 'storeClient')
    throw new Error(
      'Social sign-in needs a TailorMade development or release build. Use email in Expo Go.',
    );
  active = true;
  try {
    const redirectTo =
      Platform.OS === 'web'
        ? `${window.location.origin}/auth-callback`
        : `${Constants.expoConfig?.scheme ?? 'tailormade'}://auth-callback`;
    const { data, error } = await client.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    });
    if (error)
      throw new Error(
        `${provider === 'google' ? 'Google' : 'Apple'} sign-in is unavailable. Please try email or contact support.`,
      );
    if (!data.url) throw new Error('Could not open social sign-in. Please try again.');
    if (Platform.OS === 'web') {
      window.location.assign(data.url);
      return 'redirecting';
    }
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return 'cancelled';
    await completeSocialAuth(result.url);
    return 'success';
  } finally {
    active = false;
  }
}
