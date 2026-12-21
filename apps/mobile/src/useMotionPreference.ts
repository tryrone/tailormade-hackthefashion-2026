import { useEffect, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { createMotionPreferenceStore } from './motionPreference';
const store = createMotionPreferenceStore();
let started = false;
function start() {
  if (started) return;
  started = true;
  // One process-lifetime listener, not one listener for every button/card on screen.
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.matchMedia) {
      store.setSystemReduced(true);
      return;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => store.setSystemReduced(media.matches);
    change();
    media.addEventListener('change', change);
  } else {
    let observedChange = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (!observedChange) store.setSystemReduced(value);
      })
      .catch(() => {
        if (!observedChange) store.setSystemReduced(true);
      });
    AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      observedChange = true;
      store.setSystemReduced(value);
    });
  }
}
export function useMotionSettings() {
  const settings = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(start, []);
  return settings;
}
export function useMotionPreference() {
  return useMotionSettings().reduced;
}
