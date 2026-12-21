import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useMotionPreference } from './useMotionPreference';

export const introSceneDuration = 8000;

/** Presentation-only clock. It cannot finish onboarding or write a task/account status. */
export function useIntroPlayback({
  sceneKey,
  suspended,
  advance,
}: {
  sceneKey: string;
  suspended: boolean;
  advance: () => void;
}) {
  const reduced = useMotionPreference();
  const focused = useIsFocused();
  const [exiting, setExiting] = useState(false);
  const [revision, setRevision] = useState(0);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  // Native accessibility must be known before the first automatic scene change.
  const [screenReader, setScreenReader] = useState(Platform.OS !== 'web');
  const [webActive, setWebActive] = useState(
    () =>
      Platform.OS !== 'web' ||
      (typeof document !== 'undefined' && !document.hidden && document.hasFocus()),
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const advancing = useRef(advance);
  advancing.current = advance;
  function cancel() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }
  function restart() {
    cancel();
    setRevision((value) => value + 1);
  }
  function stop() {
    cancel();
    setExiting(true);
  }
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      restart();
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let mounted = true;
    let observedChange = false;
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => {
        if (mounted && !observedChange) setScreenReader(value);
      })
      .catch(() => {}); // Remain manual if the accessibility query is unavailable.
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', (value) => {
      observedChange = true;
      restart();
      setScreenReader(value);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const visibility = () => {
      restart();
      setWebActive(!document.hidden && document.hasFocus());
    };
    const blur = () => {
      cancel();
      setWebActive(false);
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', visibility);
    };
  }, []);
  const accessibilityPaused = reduced || screenReader;
  const playing =
    !accessibilityPaused && !suspended && !exiting && appActive && webActive && focused;
  useEffect(() => {
    cancel();
    if (playing) {
      timer.current = setTimeout(() => {
        timer.current = null;
        advancing.current();
      }, introSceneDuration);
    }
    return cancel;
  }, [playing, sceneKey, revision]);
  return {
    playing,
    accessibilityPaused,
    screenReader,
    restart,
    stop,
  };
}
