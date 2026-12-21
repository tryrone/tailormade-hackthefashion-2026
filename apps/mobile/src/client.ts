import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
// Local QA must not reuse a signed-in customer's native keychain session.
const localPreview =
  typeof __DEV__ !== 'undefined' &&
  __DEV__ &&
  process.env.EXPO_PUBLIC_LOCAL_ONLY_PREVIEW === 'true';
// Approved staging image QA uses an in-memory session, never a customer's keychain.
const stagingImageQA =
  typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_STAGING_IMAGE_QA === 'true';
if (
  stagingImageQA &&
  process.env.EXPO_PUBLIC_SUPABASE_URL !== 'https://rlrwcwrkwtwlunpxlzuw.supabase.co'
)
  throw new Error('Image QA is restricted to the verified staging project');
const isolatedAuth = localPreview || stagingImageQA;
export const configured =
  !localPreview &&
  Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
const storage = {
  getItem: async (key: string) =>
    Platform.OS === 'web'
      ? (globalThis.localStorage?.getItem(key) ?? null)
      : SecureStore.getItemAsync(key),
  setItem: async (key: string, value: string) => {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value);
    else await SecureStore.setItemAsync(key, value);
  },
  removeItem: async (key: string) => {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(key);
    else await SecureStore.deleteItemAsync(key);
  },
};
export const client = createClient(
  localPreview
    ? 'https://tailormade-backend.invalid'
    : process.env.EXPO_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321',
  localPreview
    ? 'synthetic-test-only'
    : process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'unconfigured-local-preview',
  {
    auth: {
      ...(isolatedAuth
        ? {
            storageKey: stagingImageQA
              ? 'tailormade-staging-image-qa-memory'
              : 'tailormade-local-preview-unused',
          }
        : { storage }),
      autoRefreshToken: !isolatedAuth,
      persistSession: !isolatedAuth,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  },
);
