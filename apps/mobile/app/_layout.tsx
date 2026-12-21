import { JudgeBrowserPreview } from '../src/JudgeBrowserPreview';
import { SubmissionLoader } from '../src/SubmissionLoader';
import { FeedbackHost } from '../src/feedback';
import { UpdateBanner } from '../src/UpdateBanner';
import { OnboardingProvider, useOnboarding } from '../src/Onboarding';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { BrandLoader } from '../src/BrandLoader';
import 'react-native-gesture-handler';
import React, { useEffect, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import {
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope';
import { Platform, View } from 'react-native';
import { fonts, typeScale } from '../src/typography';
import { Stack, usePathname } from 'expo-router';
import { Provider, useApp } from '../src/state';
import { useNotificationRouting } from '../src/useNotificationRouting';
import { usePalette } from '../src/ui';
import { useMotionPreference } from '../src/useMotionPreference';
import { motion } from '../src/motion';
import { LaunchPresentation, type WelcomeArtFrame } from '../src/LaunchPresentation';
import { LaunchMotionView, type LaunchKeyframes } from '../src/LaunchMotion';
const launchExitFrames: LaunchKeyframes = { '0%': { opacity: 1 }, '100%': { opacity: 0 } };
if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync().catch(() => {});
const judgeBrowser = Platform.OS === 'web' && process.env.EXPO_PUBLIC_JUDGE_BROWSER === 'true';

function NotificationRouting() {
  useNotificationRouting();
  return null;
}
function BootstrapReadiness({
  onReady,
  onPresentationReady,
}: {
  onReady: () => void;
  onPresentationReady: (welcome: boolean) => void;
}) {
  const { authReady, session, data, error } = useApp();
  const onboarding = useOnboarding();
  const path = usePathname();
  const publicRoute = ['/legal', '/auth', '/auth-callback', '/onboarding'].includes(path);
  useEffect(() => {
    if (authReady && onboarding.ready) {
      const welcome =
        path === '/onboarding' ||
        (!publicRoute &&
          ((!data && !session && !onboarding.seen.customer) ||
            (data?.role === 'tailor' && !onboarding.seen.tailor)));
      onPresentationReady(welcome);
      if (publicRoute || !session || data || error) onReady();
    }
  }, [
    authReady,
    onboarding.ready,
    onboarding.seen,
    path,
    publicRoute,
    session,
    data,
    error,
    onReady,
    onPresentationReady,
  ]);
  return null;
}
export default function Layout() {
  if (judgeBrowser)
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Provider>
          <BottomSheetModalProvider>
            <JudgeBrowserPreview />
          </BottomSheetModalProvider>
        </Provider>
      </GestureHandlerRootView>
    );
  return <AppLayout />;
}

function AppLayout() {
  const [fontFallback, setFontFallback] = useState(false);
  const [launchVisible, setLaunchVisible] = useState(true);
  const [introComplete, setIntroComplete] = useState(false);
  const [bootstrapReady, setBootstrapReady] = useState(false);
  const [presentationReady, setPresentationReady] = useState(false);
  const [welcomeInteractive, setWelcomeInteractive] = useState(false);
  const [launchWelcome, setLaunchWelcome] = useState(false);
  const [welcomeFrame, setWelcomeFrame] = useState<WelcomeArtFrame>();
  const bootstrapDecided = React.useRef(false);
  const finishBootstrap = React.useCallback(() => setBootstrapReady(true), []);
  const finishPresentation = React.useCallback((welcome = false) => {
    if (bootstrapDecided.current) return;
    bootstrapDecided.current = true;
    setLaunchWelcome(welcome);
    setPresentationReady(true);
  }, []);
  const revealWelcome = React.useCallback(() => setWelcomeInteractive(true), []);
  const dismissLaunch = React.useCallback(() => setLaunchVisible(false), []);
  const registerArt = React.useCallback((frame: WelcomeArtFrame) => {
    if (!Object.values(frame).every(Number.isFinite) || frame.width <= 0 || frame.height <= 0)
      return;
    setWelcomeFrame((current) =>
      current &&
      Object.keys(frame).every(
        (key) => current[key as keyof WelcomeArtFrame] === frame[key as keyof WelcomeArtFrame],
      )
        ? current
        : frame,
    );
  }, []);
  const nativeHidden = React.useRef(false);
  const revealBrand = React.useCallback(() => {
    if (Platform.OS === 'web' || nativeHidden.current) return;
    nativeHidden.current = true;
    requestAnimationFrame(() => void SplashScreen.hideAsync().catch(() => {}));
  }, []);
  useEffect(() => {
    const timeout = setTimeout(() => {
      finishPresentation();
      finishBootstrap();
    }, 8000);
    return () => clearTimeout(timeout);
  }, [finishBootstrap, finishPresentation]);
  const finishIntro = React.useCallback(() => setIntroComplete(true), []);
  const [introStarted, setIntroStarted] = useState(false);
  const startIntro = React.useCallback(() => setIntroStarted(true), []);
  const [launchExiting, setLaunchExiting] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.style.colorScheme = 'light';
  }, []);
  const c = usePalette();
  const reducedMotion = useMotionPreference();
  const [loaded, error] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_800ExtraBold,
  });
  useEffect(() => {
    // A font download must not leave the app behind an endless launch screen.
    if (loaded || error) return;
    const timeout = setTimeout(() => setFontFallback(true), 4000);
    return () => clearTimeout(timeout);
  }, [loaded, error]);
  const fontsReady = loaded || !!error || fontFallback;
  useEffect(() => {
    if (!fontsReady || !presentationReady) return;
    // Start the motion watchdog with the actual timeline, not before its destination
    // is measured. Keep a separate bound if the OS preference/layout never resolves.
    const timeout = setTimeout(
      finishIntro,
      introStarted
        ? (launchWelcome ? motion.brandWelcome : motion.brand) + motion.brandHold + 600
        : 8000,
    );
    return () => clearTimeout(timeout);
  }, [fontsReady, presentationReady, introStarted, launchWelcome, finishIntro]);
  useEffect(() => {
    if (!fontsReady || !introComplete || !bootstrapReady) return;
    if (reducedMotion) {
      setLaunchVisible(false);
      return;
    }
    setLaunchExiting(true);
    const timeout = setTimeout(() => setLaunchVisible(false), motion.brandExit);
    return () => clearTimeout(timeout);
  }, [fontsReady, introComplete, bootstrapReady, reducedMotion]);
  return (
    <LaunchPresentation.Provider
      value={{ ready: !launchVisible, registerArt, dismiss: dismissLaunch }}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          accessibilityElementsHidden={launchVisible && !welcomeInteractive}
          importantForAccessibility={
            launchVisible && !welcomeInteractive ? 'no-hide-descendants' : 'auto'
          }
          aria-hidden={launchVisible && !welcomeInteractive}
        >
          {fontsReady && (
            <Provider>
              <NotificationRouting />
              <OnboardingProvider>
                <BootstrapReadiness
                  onReady={finishBootstrap}
                  onPresentationReady={finishPresentation}
                />
                <BottomSheetModalProvider>
                  <StatusBar style="dark" />
                  <UpdateBanner />
                  <Stack
                    screenOptions={{
                      animation: reducedMotion ? 'none' : 'slide_from_right',
                      animationDuration: motion.navigation,
                      headerStyle: { backgroundColor: c.bg },
                      headerTintColor: c.ink,
                      headerShadowVisible: false,
                      headerBackButtonDisplayMode: 'minimal',
                      headerLargeTitleEnabled: false,
                      headerTitleStyle: { fontFamily: fonts.display, ...typeScale.body },
                      contentStyle: { backgroundColor: c.bg },
                    }}
                  >
                    <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
                    <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
                    <Stack.Screen name="onboarding" options={{ headerShown: false }} />
                    <Stack.Screen name="auth" options={{ headerShown: false }} />
                    <Stack.Screen name="sourcing" options={{ headerShown: false }} />
                    <Stack.Screen name="look" options={{ headerShown: false }} />
                    <Stack.Screen name="style-previews" options={{ headerShown: false }} />
                    <Stack.Screen name="saved-preview" options={{ headerShown: false }} />
                    <Stack.Screen name="legal" options={{ headerShown: false }} />
                    <Stack.Screen name="support" options={{ headerShown: false }} />
                    <Stack.Screen name="help" options={{ headerShown: false }} />
                    <Stack.Screen name="models" options={{ headerShown: false }} />
                    <Stack.Screen
                      name="request"
                      options={{ title: 'New outfit', headerShown: false }}
                    />
                    <Stack.Screen
                      name="order/[id]"
                      options={({ route }) => ({
                        title: 'Your outfit',
                        headerShown: false,
                        ...((route.params as { cardOrigin?: string } | undefined)?.cardOrigin ===
                        '1'
                          ? { animation: 'none' as const }
                          : {}),
                      })}
                    />
                    <Stack.Screen
                      name="order/[id]/picture"
                      options={{ title: 'Preview outfit', headerShown: false }}
                    />
                    <Stack.Screen
                      name="order/[id]/preview"
                      options={{ title: 'Saved 3D preview', headerShown: false }}
                    />
                    <Stack.Screen name="maker/[section]" options={{ headerShown: false }} />
                    <Stack.Screen name="profile/[section]" options={{ headerShown: false }} />
                    <Stack.Screen
                      name="notifications"
                      options={{ title: 'Updates', headerShown: false }}
                    />
                  </Stack>
                  <FeedbackHost />
                  <SubmissionLoader />
                </BottomSheetModalProvider>
              </OnboardingProvider>
            </Provider>
          )}
        </View>
        {launchVisible && (
          <LaunchMotionView
            playback={{ phase: launchExiting ? 'playing' : 'idle', duration: motion.brandExit }}
            frames={launchExitFrames}
            pointerEvents={welcomeInteractive ? 'none' : 'auto'}
            style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
          >
            <StatusBar style="dark" />
            <BrandLoader
              animate
              fontsReady={fontsReady}
              ready={presentationReady}
              welcome={launchWelcome}
              destination={welcomeFrame}
              onComplete={finishIntro}
              onStart={startIntro}
              onReveal={revealWelcome}
              onLayout={revealBrand}
            />
          </LaunchMotionView>
        )}
      </GestureHandlerRootView>
    </LaunchPresentation.Provider>
  );
}
