import Constants from 'expo-constants';
import { motionPreviewAllowed } from './availability';

export const motionPreviewEnabled = motionPreviewAllowed({
  development: typeof __DEV__ !== 'undefined' && __DEV__,
  appEnvironment: Constants.expoConfig?.extra?.appEnvironment,
  stagingOptIn: process.env.EXPO_PUBLIC_STAGING_MOTION_PREVIEW,
  backendUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
});
