/** Demo-only mock. No image bytes, network requests, or real inventory. */
export const clothsyLiveDemo = process.env.EXPO_PUBLIC_CLOTHSY_LIVE_DEMO === 'true';
export const tryOnDemoEnabled =
  clothsyLiveDemo || process.env.EXPO_PUBLIC_CLOTHSY_MOCK_DEMO === 'true';
export type DemoSize = 'M' | 'XL';
export type DemoPhase = 'idle' | 'generating' | 'ready' | 'unavailable';
export type DemoAction = 'start' | 'ready' | 'unavailable';

export function tryOnDemoPhase(state: DemoPhase, action: DemoAction): DemoPhase {
  if (action === 'start') return state === 'idle' || state === 'unavailable' ? 'generating' : state;
  return state === 'generating' ? action : state;
}

export function sampleMatch(size: DemoSize) {
  return size === 'M' ? { label: 'Sample garment', size, catalog: 'demo' as const } : null;
}
