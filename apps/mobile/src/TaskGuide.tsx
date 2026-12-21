import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useApp } from './state';
import { Button, Txt, light as c } from './ui';
import {
  createGuideProgressStore,
  taskGuides,
  type GuideScope,
  type GuideStatus,
  type TaskGuideId,
} from './taskGuides';
const StoreContext = createContext<ReturnType<typeof createGuideProgressStore> | null>(null);
export function TaskGuideProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(() =>
    createGuideProgressStore({
      getItem: async (key) =>
        Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItemAsync(key),
      setItem: async (key, value) => {
        if (Platform.OS === 'web') localStorage.setItem(key, value);
        else await SecureStore.setItemAsync(key, value);
      },
    }),
  );
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}
/** Inline by design: no covered controls, tap-through, competing modal or business callback. */
export function TaskGuide({
  guide,
  initiallyOpen = false,
  compact = false,
}: {
  guide: TaskGuideId;
  initiallyOpen?: boolean;
  compact?: boolean;
}) {
  const { session, data, demo, authReady } = useApp();
  const role = data?.role === 'tailor' ? 'tailor' : 'customer';
  const scope: GuideScope = demo
    ? 'demo'
    : session?.user.id
      ? `account:${session.user.id}`
      : 'guest';
  if (!authReady || taskGuides[guide].role !== role) return null;
  return (
    <GuideCard
      key={`${scope}:${role}:${guide}`}
      guide={guide}
      scope={scope}
      initiallyOpen={initiallyOpen}
      compact={compact}
    />
  );
}
function GuideCard({
  guide,
  scope,
  initiallyOpen,
  compact,
}: {
  guide: TaskGuideId;
  scope: GuideScope;
  initiallyOpen: boolean;
  compact: boolean;
}) {
  const store = useContext(StoreContext);
  const [open, setOpen] = useState(initiallyOpen);
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<GuideStatus>('unseen');
  const [storageError, setStorageError] = useState(false);
  const touched = useRef(false);
  const mounted = useRef(true);
  const definition = taskGuides[guide];
  const current = definition.steps[step];
  useEffect(() => {
    mounted.current = true;
    void store
      ?.read(scope, guide)
      .then((value) => {
        if (mounted.current && !touched.current) setStatus(value);
      })
      .catch(() => {
        if (mounted.current) setStorageError(true);
      });
    return () => {
      mounted.current = false;
    };
  }, [scope, guide, store]);
  useEffect(() => {
    if (open && Platform.OS !== 'web')
      AccessibilityInfo.announceForAccessibility(
        `Guide step ${step + 1} of ${definition.steps.length}. ${current.title}. ${current.detail}`,
      );
  }, [open, step, current, definition.steps.length]);
  function close(next: 'skipped' | 'completed') {
    touched.current = true;
    setStatus(next);
    setOpen(false);
    void store?.write(scope, guide, next).catch(() => {
      if (mounted.current) setStorageError(true);
    });
  }
  return (
    <View
      style={{
        marginVertical: compact && !open ? 0 : 10,
        borderWidth: compact && !open ? 0 : 1,
        borderColor: c.line,
        borderRadius: 16,
        backgroundColor: compact && !open ? 'transparent' : c.surface,
        padding: compact && !open ? 0 : 14,
        gap: 8,
      }}
    >
      {!open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Show me how: ${definition.title}`}
          onPress={() => {
            setStep(0);
            setOpen(true);
          }}
          style={({ pressed }) => ({
            minHeight: 48,
            justifyContent: 'center',
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Txt variant="supporting" style={{ color: c.accent, fontWeight: '600' }}>
            {compact ? 'How it works' : 'Show me how'}
          </Txt>
          {!compact && (
            <Txt variant="supporting" muted>
              {definition.title}
              {status === 'completed' ? ' · Read again' : ''}
            </Txt>
          )}
        </Pressable>
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Txt variant="supporting" muted>
              Guide · {step + 1} of {definition.steps.length}
            </Txt>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close guide"
              onPress={() => close('skipped')}
              style={{ minHeight: 48, minWidth: 48, justifyContent: 'center' }}
            >
              <Txt variant="supporting" style={{ color: c.accent }}>
                Close
              </Txt>
            </Pressable>
          </View>
          <View accessibilityLiveRegion="polite">
            <Txt accessibilityRole="header" variant="section" style={{ fontWeight: '600' }}>
              {current.title}
            </Txt>
            <Txt variant="body" style={{ marginTop: 8 }}>
              {current.detail}
            </Txt>
          </View>
          <Txt variant="supporting" muted>
            This guide only explains. It does not send, accept or pay.
          </Txt>
          <Button
            title={step === definition.steps.length - 1 ? 'Finish guide' : 'Next'}
            onPress={() =>
              step === definition.steps.length - 1
                ? close('completed')
                : setStep((s) => Math.min(s + 1, definition.steps.length - 1))
            }
          />
          {step > 0 && (
            <Button
              secondary
              title="Back"
              icon="back"
              onPress={() => setStep((s) => Math.max(0, s - 1))}
            />
          )}
          <Button secondary title="Skip guide" icon="close" onPress={() => close('skipped')} />
        </>
      )}
      {storageError && (
        <Txt variant="supporting" muted>
          Your guide choice could not be saved on this device. You can still continue.
        </Txt>
      )}
    </View>
  );
}
