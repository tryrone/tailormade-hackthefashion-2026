import { configured } from './client';
import type { SocialProvider } from './socialAuth';

// Public capability discovery only. Never send a session, cookies or user data.
// Unknown/failed settings hide social buttons; email remains usable immediately.
export async function loadSocialProviders(signal?: AbortSignal): Promise<SocialProvider[]> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!configured || !url || !key || signal?.aborted) return [];
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timeout = setTimeout(abort, 5000);
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, {
      method: 'GET',
      headers: { apikey: key },
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const settings: unknown = await response.json();
    if (!settings || typeof settings !== 'object' || !('external' in settings)) return [];
    const external = settings.external;
    if (!external || typeof external !== 'object') return [];
    return (['google', 'apple'] as const).filter(
      (provider) => (external as Record<string, unknown>)[provider] === true,
    );
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}
