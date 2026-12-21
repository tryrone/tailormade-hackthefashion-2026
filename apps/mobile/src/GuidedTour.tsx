import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  AppState,
  findNodeHandle,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tourCardHorizontalLayout } from './safeAreaLayout';
import { useApp } from './state';
import { Button, Txt, light as c } from './ui';
import type { GuideRole } from './taskGuides';
import {
  createTourProgressStore,
  guidedTourKey,
  guidedTours,
  shouldOfferTour,
  visibleTourTarget,
  type TourRect,
  type TourStatus,
  type TourTargetId,
} from './guidedTourState';

const progress = createTourProgressStore({
  getItem: async (key) =>
    Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItemAsync(key),
  setItem: async (key, value) => {
    if (Platform.OS === 'web') localStorage.setItem(key, value);
    else await SecureStore.setItemAsync(key, value);
  },
});
const Targets = createContext<(id: TourTargetId, node: View | null) => void>(() => {});
/** A non-interactive wrapper: the guide never presses or navigates through a product control. */
export function GuidedTourTarget({
  id,
  children,
}: {
  id: TourTargetId;
  children: React.ReactElement<{ ref?: React.Ref<View>; collapsable?: boolean }>;
}) {
  const register = useContext(Targets);
  const ref = useCallback((node: View | null) => register(id, node), [id, register]);
  return React.cloneElement(children, { ref, collapsable: false });
}
export function GuidedTourProvider({ children }: { children: React.ReactNode }) {
  const { session, data, demo, authReady } = useApp();
  const accountId =
    !demo && authReady && session?.user.id === data?.profile.id ? (session?.user.id ?? null) : null;
  const role = data?.role === 'tailor' ? 'tailor' : 'customer';
  return (
    <TourSession key={`${accountId ?? 'preview'}:${role}`} accountId={accountId} role={role}>
      {children}
    </TourSession>
  );
}
function TourSession({
  accountId,
  role,
  children,
}: {
  accountId: string | null;
  role: GuideRole;
  children: React.ReactNode;
}) {
  const targets = useRef(new Map<TourTargetId, View>());
  const register = useCallback((id: TourTargetId, node: View | null) => {
    if (node) targets.current.set(id, node);
    else targets.current.delete(id);
  }, []);
  const pathname = usePathname();
  const { tour } = useGlobalSearchParams<{ tour?: string }>();
  const home = pathname === '/' || pathname === '/index';
  const key = accountId ? guidedTourKey(accountId, role) : null;
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<TourStatus>('unseen');
  const [step, setStep] = useState<number | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const offered = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    if (key)
      void progress
        .read(key)
        .then((value) => {
          if (mounted.current) {
            setStatus(value);
            setLoaded(true);
          }
        })
        .catch(() => {
          // Unknown storage state must not keep interrupting a returning user. Manual replay still works.
          if (mounted.current) setStorageError(true);
        });
    return () => {
      mounted.current = false;
    };
  }, [key]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!home) {
      setStep(null);
      return;
    }
    if (!active) return;
    if (tour === '1') {
      offered.current = true;
      setStep(-1);
      router.setParams({ tour: undefined });
    } else if (!offered.current && shouldOfferTour({ accountId, home, active, loaded, status })) {
      offered.current = true;
      setStep(-1);
    }
  }, [home, active, loaded, status, accountId, tour]);
  const save = useCallback(
    (value: Exclude<TourStatus, 'unseen'>) => {
      setStatus(value);
      if (key)
        void progress.write(key, value).catch(() => {
          if (mounted.current) setStorageError(true);
        });
    },
    [key],
  );
  const shown = useCallback(() => save('shown'), [save]);
  const close = useCallback(() => {
    save('skipped');
    setStep(null);
  }, [save]);
  return (
    <Targets.Provider value={register}>
      {children}
      {step !== null && home && (
        <TourOverlay
          role={role}
          step={step}
          targets={targets.current}
          storageError={storageError}
          onShown={shown}
          onClose={close}
          onBack={() => setStep((s) => (s === null ? null : Math.max(-1, s - 1)))}
          onNext={() => {
            if (step === guidedTours[role].length - 1) {
              save('completed');
              setStep(null);
            } else
              setStep((s) => (s === null ? null : Math.min(s + 1, guidedTours[role].length - 1)));
          }}
        />
      )}
    </Targets.Provider>
  );
}
function TourOverlay({
  role,
  step,
  targets,
  storageError,
  onShown,
  onClose,
  onBack,
  onNext,
}: {
  role: GuideRole;
  step: number;
  targets: Map<TourTargetId, View>;
  storageError: boolean;
  onShown: () => void;
  onClose: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [rect, setRect] = useState<TourRect | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const [presented, setPresented] = useState(false);
  const heading = useRef<View>(null);
  const dialogId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const current = step >= 0 ? guidedTours[role][step] : null;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    return () => {
      // Run after the modal has left the native accessibility tree. No business action is fired.
      setTimeout(() => {
        const target = targets.get('index');
        if (target) {
          const node = findNodeHandle(target);
          if (node) AccessibilityInfo.setAccessibilityFocus(node);
        }
      }, 100);
    };
  }, [targets]);
  const title =
    current?.title ??
    (role === 'tailor' ? 'A quick tour of your workroom' : 'A quick tour of TailorMade');
  useEffect(() => {
    setRect(null);
    if (!current) return;
    let cancelled = false;
    const measure = () => {
      const node = targets.get(current.target);
      if (!node) {
        setRect(null);
        return;
      }
      node.measureInWindow((x, y, w, h) => {
        if (cancelled) return;
        const next = { x, y, width: w, height: h };
        setRect(visibleTourTarget(next, width, height) ? next : null);
      });
    };
    measure();
    // Recheck layout/rotation/keyboard changes without animated spotlights or stale target rectangles.
    const timer = setInterval(measure, 250);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [current, targets, width, height]);
  useEffect(() => {
    if (!presented) return;
    if (Platform.OS === 'web') {
      document.getElementById(`${dialogId}-heading`)?.focus();
    } else {
      const node = findNodeHandle(heading.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
      AccessibilityInfo.announceForAccessibility(
        current
          ? `Tour step ${step + 1} of ${guidedTours[role].length}. ${title}. ${current.detail}`
          : title,
      );
    }
  }, [presented, step, title, current, role, dialogId]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const previous = document.activeElement as HTMLElement | null;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const nodes = Array.from(
        document
          .getElementById(dialogId)
          ?.querySelectorAll<HTMLElement>('[role="button"], button') ?? [],
      ).filter((n) => n.getAttribute('aria-disabled') !== 'true' && n.offsetParent !== null);
      const first = nodes[0],
        last = nodes.at(-1);
      if (!first || !last) return;
      const focused = document.activeElement as HTMLElement;
      if (event.shiftKey && (focused === first || !nodes.includes(focused))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (focused === last || !nodes.includes(focused))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', keydown, true);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      if (previous?.isConnected && previous !== document.body) previous.focus();
      else (targets.get('index') as unknown as HTMLElement | undefined)?.focus?.();
    };
  }, [dialogId, targets]);
  const anchored =
    current &&
    rect &&
    fontScale <= 1.3 &&
    cardHeight > 0 &&
    rect.y - cardHeight - 24 >= insets.top + 12;
  const { cardWidth, cardLeft } = tourCardHorizontalLayout(width, insets);
  return (
    <Modal
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={[
        'portrait',
        'portrait-upside-down',
        'landscape-left',
        'landscape-right',
      ]}
      visible
      onRequestClose={onClose}
      onShow={() => {
        setPresented(true);
        onShown();
      }}
    >
      <View style={{ flex: 1 }} accessibilityViewIsModal>
        {/* These views intercept all taps, including the highlighted control. Next only teaches. */}
        {anchored && rect ? (
          <>
            <View style={[s.shade, { top: 0, left: 0, right: 0, height: rect.y }]} />
            <View style={[s.shade, { top: rect.y + rect.height, left: 0, right: 0, bottom: 0 }]} />
            <View style={[s.shade, { top: rect.y, left: 0, width: rect.x, height: rect.height }]} />
            <View
              style={[
                s.shade,
                { top: rect.y, left: rect.x + rect.width, right: 0, height: rect.height },
              ]}
            />
            <View
              testID="tour-highlight"
              accessible={false}
              style={{
                position: 'absolute',
                left: rect.x,
                top: rect.y,
                width: rect.width,
                height: rect.height,
                borderWidth: 3,
                borderColor: c.accent,
                borderRadius: 28,
              }}
            />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, s.shade]} />
        )}
        <View
          pointerEvents="box-none"
          style={
            anchored && rect
              ? {
                  position: 'absolute',
                  left: cardLeft,
                  top: rect.y - cardHeight - 16,
                  width: cardWidth,
                }
              : {
                  flex: 1,
                  justifyContent: 'center',
                  alignItems: 'center',
                  paddingLeft: insets.left + 16,
                  paddingRight: insets.right + 16,
                  paddingTop: insets.top + 16,
                  paddingBottom: insets.bottom + 16,
                }
          }
        >
          <View
            nativeID={dialogId}
            role="dialog"
            accessibilityLabel="Guided tour"
            aria-modal
            onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
            style={[
              s.card,
              { width: cardWidth, maxHeight: height - insets.top - insets.bottom - 40 },
            ]}
          >
            <ScrollView
              contentContainerStyle={{ padding: 20, gap: 12 }}
              keyboardShouldPersistTaps="handled"
            >
              <Txt variant="supporting" muted>
                {current
                  ? `Tour · ${step + 1} of ${guidedTours[role].length} · ${current.label}`
                  : 'Welcome · Optional tour'}
              </Txt>
              <View
                ref={heading}
                nativeID={`${dialogId}-heading`}
                tabIndex={-1}
                accessible
                accessibilityRole="header"
                accessibilityLabel={title}
              >
                <Txt variant="section" style={{ fontWeight: '600' }}>
                  {title}
                </Txt>
              </View>
              <Txt>
                {current?.detail ??
                  'See where to find the main controls in three short steps. You can skip now and replay the tour any time from Help in Account.'}
              </Txt>
              <Txt variant="supporting" muted>
                This tour only explains. It does not send, accept or pay.
              </Txt>
              {storageError && (
                <Txt variant="supporting" muted>
                  Your tour choice could not be saved on this device. You can still continue.
                </Txt>
              )}
              <Button
                title={
                  current
                    ? step === guidedTours[role].length - 1
                      ? 'Finish tour'
                      : 'Next'
                    : 'Start tour'
                }
                onPress={onNext}
              />
              {step >= 0 && <Button secondary title="Back" icon="back" onPress={onBack} />}
              <Button secondary title="Skip tour" icon="close" onPress={onClose} />
              <Button secondary title="Close tour" icon="close" onPress={onClose} />
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  shade: { position: 'absolute', backgroundColor: 'rgba(24,23,21,0.48)' },
  card: {
    backgroundColor: c.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.line,
    overflow: 'hidden',
    boxShadow: '0px 8px 32px rgba(24,23,21,0.18)',
  },
});
