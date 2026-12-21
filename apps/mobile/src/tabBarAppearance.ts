export type TabBarMaterial = 'solid' | 'liquid-glass' | 'blur';
export function tabBarMaterial(
  platform: string,
  reduceTransparency: boolean,
  glassAvailable: boolean,
): TabBarMaterial {
  // Android uses paper to avoid capturing and compositing the live tab stack.
  if (platform === 'android' || platform === 'web' || reduceTransparency) return 'solid';
  return platform === 'ios' && glassAvailable ? 'liquid-glass' : 'blur';
}
