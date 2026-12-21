import type { ConfigContext, ExpoConfig } from 'expo/config';
export default ({ config }: ConfigContext): ExpoConfig => {
  const stage = process.env.APP_ENV !== 'production';
  const backend = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (
    stage &&
    backend &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(backend) &&
    backend !== 'https://rlrwcwrkwtwlunpxlzuw.supabase.co'
  )
    throw new Error('Staging builds must use the TailorMade staging backend.');
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (
    stage &&
    backend === 'https://rlrwcwrkwtwlunpxlzuw.supabase.co' &&
    key?.split('.').length === 3
  ) {
    const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString());
    if (claims.ref !== 'rlrwcwrkwtwlunpxlzuw' || claims.role !== 'anon')
      throw new Error('Staging builds require the matching staging public key.');
  }
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? config.extra?.eas?.projectId;
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  return {
    ...config,
    name: stage ? 'TailorMade Staging' : 'TailorMade',
    slug: 'tailormade',
    owner: 'tyrone',
    scheme: stage ? 'tailormade-staging' : 'tailormade',
    ios: {
      ...config.ios,
      bundleIdentifier: stage ? 'com.tailormade.pilot.staging' : 'com.tailormade.pilot',
    },
    android: {
      ...config.android,
      package: stage ? 'com.tailormade.pilot.staging' : 'com.tailormade.pilot',
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    runtimeVersion: { policy: 'fingerprint' },
    updates: {
      enabled: !!projectId,
      ...(projectId ? { url: `https://u.expo.dev/${projectId}` } : {}),
      checkAutomatically: 'NEVER',
      fallbackToCacheTimeout: 0,
      requestHeaders: { 'expo-channel-name': stage ? 'staging' : 'production' },
    },
    extra: {
      ...config.extra,
      appEnvironment: stage ? 'staging' : 'production',
      ...(projectId ? { eas: { projectId } } : {}),
    },
  };
};
