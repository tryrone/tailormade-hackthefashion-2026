import { FabricReveal } from './FabricReveal';
import { useLaunchPresentation } from './LaunchPresentation';
import { SafeAreaView } from 'react-native-safe-area-context';
import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import {
  AccessibilityInfo,
  Platform,
  View,
  Pressable,
  useWindowDimensions,
  ScrollView,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { IllustrativeModelPreferenceProvider } from './useIllustrativeModelPreference';
import { IllustrativeModelChoices } from './IllustrativeModelChoices';
import { TaskGuideProvider } from './TaskGuide';
import { OnboardingScene } from './OnboardingScenes';
import { onboardingScenes } from './onboardingStory';
import { useIntroPlayback } from './useIntroPlayback';
import { Icon } from './Icon';
import { MotionPressable } from './MotionFeedback';
import { fonts } from './typography';
import { BackButton, Brand, Button, PageTitle, Page, Txt, light as c } from './ui';
type Role = 'customer' | 'tailor';
const Context = createContext<{
  ready: boolean;
  seen: Partial<Record<Role, boolean>>;
  finish: (r: Role) => Promise<void>;
}>({ ready: false, seen: {}, finish: async () => {} });
const key = (r: Role) => `tailormade.onboarding.v1.${r}`;
export function OnboardingProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false),
    [seen, setSeen] = useState<Partial<Record<Role, boolean>>>({});
  useEffect(() => {
    Promise.all(
      (['customer', 'tailor'] as Role[]).map(async (r) => [
        r,
        Platform.OS === 'web'
          ? localStorage.getItem(key(r))
          : await SecureStore.getItemAsync(key(r)),
      ]),
    )
      .then((entries) => setSeen(Object.fromEntries(entries.map(([r, v]) => [r, v === 'done']))))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  async function finish(r: Role) {
    setSeen((s) => ({ ...s, [r]: true }));
    try {
      if (Platform.OS === 'web') localStorage.setItem(key(r), 'done');
      else await SecureStore.setItemAsync(key(r), 'done');
    } catch {
      /* Continue this session if device storage is unavailable. */
    }
  }
  return (
    <Context.Provider value={{ ready, seen, finish }}>
      <IllustrativeModelPreferenceProvider>
        <TaskGuideProvider>{children}</TaskGuideProvider>
      </IllustrativeModelPreferenceProvider>
    </Context.Provider>
  );
}
export const useOnboarding = () => useContext(Context);

export function Onboarding({
  role,
  onDone,
  onStart = onDone,
  onSignIn = onDone,
}: {
  role: Role;
  onDone: () => void;
  onStart?: () => void;
  onSignIn?: () => void;
}) {
  const [step, setStep] = useState(0),
    [models, setModels] = useState(false);
  const { width, height, fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const [contentHeight, setContentHeight] = useState(0);
  const landscape = width > height && height < 600;
  const compact = height < 700 || fontScale > 1.25;
  const pages = onboardingScenes[role];
  const activeStep = Math.min(step, pages.length - 1);
  const scene = pages[activeStep];
  const lastStep = activeStep === pages.length - 1;
  const launch = useLaunchPresentation();
  const playback = useIntroPlayback({
    sceneKey: `${role}:${activeStep}`,
    suspended: models || !launch.ready,
    advance: () => setStep((v) => (v + 1) % pages.length),
  });
  useEffect(() => {
    setStep(0);
    setModels(false);
  }, [role]);
  const primaryTitle = lastStep
    ? role === 'tailor'
      ? 'Open my workroom'
      : 'Get started'
    : activeStep === 0
      ? role === 'tailor'
        ? 'See the workroom'
        : 'Find my style'
      : role === 'tailor'
        ? 'Keep it together'
        : 'That feels like me';
  const dark = false;
  const background = c.bg;
  const ink = c.ink;
  function leave(action: () => void) {
    launch.dismiss();
    playback.stop();
    action();
  }
  function selectStep(index: number) {
    launch.dismiss();
    playback.restart();
    setStep(index);
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (Platform.OS !== 'web' && playback.screenReader)
      AccessibilityInfo.announceForAccessibility(
        `Introduction ${index + 1} of ${pages.length}. ${pages[index].title} ${pages[index].detail}`,
      );
  }
  if (models)
    return (
      <Page
        footer={
          <Button
            title="Back to introduction"
            icon="back"
            secondary
            onPress={() => {
              playback.restart();
              setModels(false);
            }}
          />
        }
      >
        <PageTitle>Choose a starting model</PageTitle>
        <IllustrativeModelChoices />
      </Page>
    );
  const heroHeight = landscape
    ? Math.max(96, Math.min(150, height * 0.34))
    : compact
      ? Math.max(100, Math.min(170, height * 0.23))
      : Math.min(
          390,
          height * 0.42,
          contentHeight ? Math.max(140, contentHeight * 0.55) : height * 0.34,
        );
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: background }}
      testID="personal-stylist-onboarding"
    >
      <View
        style={{
          width: '100%',
          maxWidth: landscape ? 820 : 450,
          alignSelf: 'center',
          paddingHorizontal: 24,
          paddingTop: 12,
          paddingBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <View
          style={{
            backgroundColor: c.surface,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderRadius: 40,
          }}
        >
          <Brand studio={role === 'tailor'} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip introduction"
          onPress={() => leave(onDone)}
          style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Txt variant="supporting" style={{ color: ink, fontWeight: '600' }}>
            Skip
          </Txt>
        </Pressable>
      </View>
      <ScrollView
        ref={scroll}
        onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          width: '100%',
          maxWidth: landscape ? 820 : 450,
          alignSelf: 'center',
          paddingHorizontal: 24,
          paddingVertical: landscape ? 6 : 12,
        }}
      >
        <View
          style={{
            flexDirection: landscape ? 'row' : 'column',
            alignItems: 'center',
            gap: landscape ? 28 : compact ? 12 : 24,
          }}
        >
          <View
            testID="intro-hero-composition"
            style={{ height: heroHeight, width: landscape ? '48%' : '100%' }}
          >
            {activeStep === 0 ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <FabricReveal
                  width={Math.min(320, width - 48, (heroHeight * 320) / 280)}
                  onFrame={launch.registerArt}
                />
              </View>
            ) : (
              <OnboardingScene
                scene={scene.id}
                role={role}
                description={scene.illustration}
                paused={!playback.playing}
              />
            )}
          </View>
          <View style={{ width: landscape ? '48%' : '100%', paddingHorizontal: 4 }}>
            <View
              testID="intro-copy"
              accessibilityLiveRegion="none"
              style={{ alignItems: 'flex-start', gap: compact ? 10 : 14 }}
            >
              <Txt
                variant="caption"
                style={{ color: ink, letterSpacing: 2, fontWeight: '700', opacity: 0.8 }}
              >
                {role === 'customer' ? 'YOUR STYLE, YOUR WAY' : 'THE GOOD-HANDS STUDIO'}
              </Txt>
              <Txt
                accessibilityRole="header"
                style={{
                  fontFamily: fonts.brand,
                  fontSize: compact ? 32 : width < 360 ? 33 : 42,
                  lineHeight: compact ? 38 : width < 360 ? 39 : 48,
                  letterSpacing: -1.6,
                  textAlign: 'left',
                  color: ink,
                }}
              >
                {activeStep === 0 && role === 'customer' ? 'Made for you.' : scene.title}
              </Txt>
              <Txt
                style={{
                  color: ink,
                  fontSize: compact ? 14 : 15,
                  lineHeight: compact ? 20 : 23,
                  textAlign: 'left',
                  maxWidth: 365,
                  opacity: 0.9,
                }}
              >
                {scene.detail}
              </Txt>
            </View>
            {role === 'customer' && scene.id === 'measurements-model' && (
              <Pressable
                testID="intro-model-link"
                accessibilityRole="button"
                accessibilityLabel="Choose a model"
                onPress={() => {
                  playback.restart();
                  setModels(true);
                }}
                style={{
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 8,
                }}
              >
                <Txt variant="supporting" style={{ color: c.accent, fontWeight: '700' }}>
                  Explore a starting model ↗
                </Txt>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>
      <View
        testID="intro-footer"
        style={{
          width: '100%',
          maxWidth: landscape ? 540 : 480,
          alignSelf: 'center',
          paddingHorizontal: 28,
          paddingTop: 8,
          paddingBottom: 8,
          gap: 6,
        }}
      >
        <View
          testID="intro-navigation"
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          {activeStep > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous introduction"
              onPress={() => selectStep(activeStep - 1)}
              style={{
                minWidth: 44,
                minHeight: 44,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Icon name="back" color={ink} size={21} />
            </Pressable>
          ) : (
            <View style={{ width: 44 }} />
          )}
          <View testID="intro-pagination" style={{ flexDirection: 'row' }}>
            {pages.map((p, index) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Show introduction ${index + 1} of ${pages.length}: ${p.title}`}
                accessibilityState={{ selected: index === activeStep }}
                {...(Platform.OS === 'web'
                  ? { 'aria-current': index === activeStep ? 'step' : undefined }
                  : {})}
                onPress={() => selectStep(index)}
                style={{
                  width: index === activeStep ? 36 : 24,
                  minHeight: 44,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <View
                  testID={`intro-dot-mark-${index + 1}`}
                  style={{
                    width: index === activeStep ? 30 : 7,
                    height: 5,
                    borderRadius: 8,
                    backgroundColor: ink,
                    opacity: index === activeStep ? 1 : 0.4,
                  }}
                />
              </Pressable>
            ))}
          </View>
          <View style={{ width: 44 }} />
        </View>
        <MotionPressable
          testID="intro-primary-action"
          accessibilityRole="button"
          accessibilityLabel={primaryTitle}
          onPress={() => (lastStep ? leave(onStart) : selectStep(activeStep + 1))}
          style={({ pressed }) => ({
            minHeight: 56,
            borderRadius: 16,
            paddingHorizontal: 24,
            paddingVertical: 17,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: dark ? c.lime : c.ink,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Txt
            variant="button"
            style={{
              fontFamily: fonts.bold,
              color: dark ? c.ink : c.surface,
              flex: 1,
              textAlign: 'center',
            }}
          >
            {primaryTitle}
          </Txt>
          <Icon name="forward" color={dark ? c.ink : c.surface} size={21} />
        </MotionPressable>
        {role === 'customer' ? (
          <Pressable
            testID="intro-signin-link"
            accessibilityRole="button"
            accessibilityLabel="Sign in"
            onPress={() => leave(onSignIn)}
            style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Txt variant="supporting" style={{ color: ink }}>
              Already have an account?{' '}
              <Txt variant="supporting" style={{ color: ink, fontWeight: '700' }}>
                Sign in
              </Txt>
            </Txt>
          </Pressable>
        ) : (
          <Txt variant="caption" style={{ color: ink, textAlign: 'center', paddingVertical: 8 }}>
            For invited and approved tailoring partners.
          </Txt>
        )}
      </View>
    </SafeAreaView>
  );
}
