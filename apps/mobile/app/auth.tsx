import { StylistArt } from '../src/StylistArt';
import { showFeedback } from '../src/feedback';
import { signInSocial, type SocialProvider } from '../src/socialAuth';
import { loadSocialProviders } from '../src/authProviders';
import { Sheet } from '../src/Sheet';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  useWindowDimensions,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BrandMark } from '../src/BrandMark';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { submissionLoading } from '../src/submissionLoading';
import { client, configured } from '../src/client';
import { BackButton, Brand, Heading, Txt, light as c } from '../src/ui';
import { typeScale, fonts } from '../src/typography';

// Staging Auth enforces smtp_max_frequency=60; the resend UI must not offer an earlier retry.
const emailResendCooldownSeconds = 60;

type Screen = 'welcome' | 'signin' | 'signup' | 'verify' | 'forgot' | 'sent' | 'reset' | 'done';
export default function Auth() {
  const { height } = useWindowDimensions();
  const params = useLocalSearchParams<{ entry?: string; returnTo?: string }>();
  const [screen, setScreen] = useState<Screen>(
    params.entry === 'signin' ? 'signin' : params.entry === 'signup' ? 'signup' : 'welcome',
  );
  const readDraft = () => {
    try {
      return Platform.OS === 'web'
        ? JSON.parse(sessionStorage.getItem('tailormade.auth-draft') || '{}')
        : {};
    } catch {
      return {};
    }
  };
  const [email, setEmail] = useState<string>(() => readDraft().email || ''),
    [name, setName] = useState<string>(() => readDraft().name || ''),
    [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [providers, setProviders] = useState<SocialProvider[]>([]);
  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    void loadSocialProviders(controller.signal).then((enabled) => {
      if (mounted) setProviders(enabled);
    });
    return () => {
      mounted = false;
      controller.abort();
    };
  }, []);
  const [cooldown, setCooldown] = useState(0),
    [recoveryReady, setRecoveryReady] = useState(false),
    [policy, setPolicy] = useState('');
  const cooldownUntil = useRef(0);
  function beginEmailCooldown() {
    cooldownUntil.current = Date.now() + emailResendCooldownSeconds * 1000;
    setCooldown(emailResendCooldownSeconds);
  }
  useEffect(() => {
    if (Platform.OS === 'web') sessionStorage.removeItem('tailormade.auth-draft');
  }, []);
  const scroll = useRef<ScrollView>(null),
    handled = useRef('');
  const url = Linking.useURL();
  function go(next: Screen) {
    setScreen(next);
    setError('');
    setPassword('');
    setVisible(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(
      () => setCooldown(Math.max(0, Math.ceil((cooldownUntil.current - Date.now()) / 1000))),
      1000,
    );
    return () => clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    if (!url || handled.current === url) return;
    const parsed = new URL(url),
      hash = new URLSearchParams(parsed.hash.slice(1));
    if (parsed.pathname === '/auth-callback' || parsed.hostname === 'auth-callback') return;
    const code = parsed.searchParams.get('code'),
      token = hash.get('access_token'),
      refresh = hash.get('refresh_token');
    const recovery = ['recovery', 'invite'].includes(
      hash.get('type') || parsed.searchParams.get('flow') || parsed.searchParams.get('type') || '',
    );
    const linkError = hash.get('error_description') || parsed.searchParams.get('error_description');
    if (!code && !(token && refresh) && !linkError) return;
    handled.current = url;
    go(recovery ? 'reset' : 'verify');
    setBusy(true);
    void (async () => {
      try {
        if (linkError)
          throw new Error('This email link has expired or is invalid. Please request a new one.');
        const result = code
          ? await client.auth.exchangeCodeForSession(code)
          : await client.auth.setSession({ access_token: token!, refresh_token: refresh! });
        if (result.error) throw result.error;
        if (recovery) setRecoveryReady(true);
        else router.replace('/');
      } catch {
        setError('This email link has expired or is invalid. Please request a new one.');
        setRecoveryReady(false);
      } finally {
        setBusy(false);
      }
    })();
  }, [url]);
  const redirect = (recovery = false) =>
    Linking.createURL('auth', { queryParams: { flow: recovery ? 'recovery' : 'verify' } });
  async function perform(resend = false) {
    if (busy || (cooldown > 0 && ['signup', 'verify', 'forgot', 'sent'].includes(screen))) return;
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim()) && screen !== 'reset') {
      setError('Enter a valid email address.');
      return;
    }
    if (!resend && screen === 'signup' && !name.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (
      !resend &&
      ['signin', 'signup', 'reset'].includes(screen) &&
      (!password || (screen !== 'signin' && password.length < 12))
    ) {
      setError(
        screen === 'signin'
          ? 'Enter your password.'
          : 'Use at least 12 characters for your password.',
      );
      return;
    }
    if (!configured) {
      setError(
        'Account services are not connected in this build. Please try again once setup is complete.',
      );
      return;
    }
    const label =
      screen === 'signin'
        ? 'Signing in…'
        : screen === 'signup'
          ? 'Creating your account…'
          : screen === 'reset'
            ? 'Saving your new password…'
            : 'Sending your email…';
    setBusy(true);
    try {
      await submissionLoading.run(label, async () => {
        const address = email.trim();
        if (screen === 'signin') {
          const { error } = await client.auth.signInWithPassword({ email: address, password });
          if (error) throw error;
          showFeedback('success', 'You’re signed in');
          // Only a fixed internal preview destination is accepted, never an arbitrary redirect.
          router.replace(
            params.returnTo === 'visual-outfit-preview' ? '/visual-outfit-preview' : '/',
          );
        } else if (screen === 'signup') {
          const { data, error } = await client.auth.signUp({
            email: address,
            password,
            options: { data: { name: name.trim() }, emailRedirectTo: redirect() },
          });
          if (error) throw error;
          if (data.session) router.replace('/');
          else {
            go('verify');
            beginEmailCooldown();
          }
        } else if (screen === 'verify') {
          const { error } = await client.auth.resend({
            type: 'signup',
            email: address,
            options: { emailRedirectTo: redirect() },
          });
          if (error) throw error;
          beginEmailCooldown();
        } else if (screen === 'reset') {
          if (!recoveryReady)
            throw new Error(
              'Open a valid reset link from your email before choosing a new password.',
            );
          const { error } = await client.auth.updateUser({ password });
          if (error) throw error;
          const signout = await client.auth.signOut();
          if (signout.error) throw signout.error;
          setRecoveryReady(false);
          showFeedback('success', 'Password updated', 'Sign in with your new password.');
          go('done');
        } else {
          const { error } = await client.auth.resetPasswordForEmail(address, {
            redirectTo: redirect(true),
          });
          if (error) throw error;
          showFeedback(
            'success',
            'Check your email',
            'If an account exists for this address, a reset link is on its way.',
          );
          go('sent');
          beginEmailCooldown();
        }
      });
    } catch (e) {
      const message =
        e instanceof Error ? e.message : String((e as { message?: string }).message || e);
      const limited = (e as { status?: number }).status === 429;
      if (limited && ['signup', 'verify', 'forgot', 'sent'].includes(screen)) beginEmailCooldown();
      setError(
        limited
          ? 'Please wait a minute before trying again.'
          : message === 'Invalid login credentials'
            ? 'That email and password didn’t match. Check your details and try again.'
            : message,
      );
    } finally {
      setBusy(false);
    }
  }
  async function social(provider: SocialProvider) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (Platform.OS === 'web')
        sessionStorage.setItem('tailormade.auth-draft', JSON.stringify({ email, name }));
      const result = await signInSocial(provider);
      if (result === 'success') {
        showFeedback('success', 'You’re signed in');
        // Only a fixed internal preview destination is accepted, never an arbitrary redirect.
        router.replace(
          params.returnTo === 'visual-outfit-preview' ? '/visual-outfit-preview' : '/',
        );
      } else if (result === 'cancelled')
        setError('Sign-in cancelled. Your form details are still here.');
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Social sign-in could not be completed. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  const socialButtons =
    providers.length > 0 ? (
      <View style={{ gap: 12, marginBottom: 22 }}>
        {providers.map((provider) => (
          <Pressable
            key={provider}
            accessibilityRole="button"
            accessibilityLabel={`Continue with ${provider === 'google' ? 'Google' : 'Apple'}`}
            accessibilityState={{ disabled: busy, busy }}
            disabled={busy}
            onPress={() => void social(provider)}
            style={({ pressed }) => ({
              minHeight: 52,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 13,
              padding: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              backgroundColor: provider === 'apple' ? c.ink : c.surface,
              opacity: busy ? 0.5 : pressed ? 0.75 : 1,
            })}
          >
            <Ionicons
              name={provider === 'google' ? 'logo-google' : 'logo-apple'}
              size={21}
              color={provider === 'apple' ? c.bg : c.ink}
            />
            <Txt
              variant="supporting"
              style={{ fontFamily: fonts.semibold, color: provider === 'apple' ? c.bg : c.ink }}
            >
              Continue with {provider === 'google' ? 'Google' : 'Apple'}
            </Txt>
          </Pressable>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
          <Txt variant="caption" muted>
            or continue with email
          </Txt>
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
        </View>
      </View>
    ) : null;
  const link = (label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={[s.link, { opacity: disabled || busy ? 0.45 : 1 }]}
    >
      <Txt variant="supporting" style={{ color: c.accent, fontFamily: fonts.semibold }}>
        {label}
      </Txt>
    </Pressable>
  );
  const button = (label: string, onPress: () => void, secondary = false, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy || disabled, busy }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        {
          backgroundColor: secondary ? c.soft : c.ink,
          opacity: busy || disabled ? 0.5 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={c.muted} />
      ) : (
        <>
          <Txt
            variant="button"
            style={{ flex: 1, fontFamily: fonts.semibold, color: secondary ? c.ink : c.bg }}
          >
            {label}
          </Txt>
          <Ionicons name="arrow-forward-outline" size={17} color={secondary ? c.ink : c.bg} />
        </>
      )}
    </Pressable>
  );
  function field(
    label: string,
    value: string,
    change: (v: string) => void,
    kind: 'email' | 'name' | 'password',
    hint?: string,
  ) {
    const props: TextInputProps =
      kind === 'password'
        ? {
            secureTextEntry: !visible,
            autoComplete: screen === 'signin' ? 'current-password' : 'new-password',
          }
        : { autoComplete: kind, keyboardType: kind === 'email' ? 'email-address' : 'default' };
    return (
      <View style={{ gap: 7 }}>
        <Txt variant="label" style={{ fontFamily: fonts.semibold }}>
          {label}
        </Txt>
        <View>
          <TextInput
            accessibilityLabel={label}
            value={value}
            onChangeText={change}
            editable={!busy}
            placeholder={
              kind === 'email'
                ? 'you@example.com'
                : kind === 'name'
                  ? 'Your full name'
                  : 'Enter your password'
            }
            placeholderTextColor={c.muted}
            autoCapitalize={kind === 'name' ? 'words' : 'none'}
            autoCorrect={false}
            {...props}
            allowFontScaling
            maxFontSizeMultiplier={0}
            style={[s.input, typeScale.input, kind === 'password' && { paddingRight: 50 }]}
            onSubmitEditing={() => void perform()}
          />
          {kind === 'password' && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={visible ? 'Hide password' : 'Show password'}
              accessibilityState={{ checked: visible }}
              onPress={() => setVisible(!visible)}
              style={s.eye}
            >
              <Ionicons
                name={visible ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={c.muted}
              />
            </Pressable>
          )}
        </View>
        {hint && (
          <Txt variant="caption" muted>
            {hint}
          </Txt>
        )}
      </View>
    );
  }
  const trust = (
    <View style={s.trust}>
      <Ionicons name="lock-closed-outline" size={13} color={c.muted} />
      <Txt variant="caption" muted>
        Your measurements and references stay private.
      </Txt>
    </View>
  );
  const box = (text: string) => (
    <View style={s.helper}>
      <Txt variant="caption" muted>
        {text}
      </Txt>
    </View>
  );
  const illustration = (shield = false) => (
    <View style={s.illustration}>
      <Ionicons
        name={shield ? 'shield-checkmark-outline' : 'mail-outline'}
        size={46}
        color={c.ink}
      />
      <View style={s.seal}>
        <Ionicons name="checkmark" size={15} color="white" />
      </View>
    </View>
  );
  const headings: Record<Exclude<Screen, 'welcome'>, [string, string, string, string]> = {
    signin: [
      'YOUR PERSONAL ATELIER',
      'Welcome',
      'back.',
      'Your measurements, saved inspiration, and outfits. Right where you left them.',
    ],
    signup: [
      'A FIT THAT’S ENTIRELY YOURS',
      'Make it',
      'personal.',
      'One account for your style, your measurements, and every piece we make together.',
    ],
    verify: [
      'ONE LAST STITCH',
      'Check your',
      'inbox.',
      'Open the confirmation link in your email to verify your account.',
    ],
    forgot: [
      'LET’S GET YOU BACK IN',
      'A fresh',
      'start.',
      'Enter the email you use for TailorMade. We’ll help you reset your password.',
    ],
    sent: [
      'YOUR NEXT STEP',
      'Check your',
      'email.',
      'If an account exists for this address, a password reset link will arrive shortly.',
    ],
    reset: [
      'MAKE YOURSELF AT HOME AGAIN',
      'A new',
      'beginning.',
      'Choose a new password for your account. Keep it somewhere only you can access.',
    ],
    done: [
      'ALL SET',
      'Back to',
      'your style.',
      'Your password has been updated. Sign in with your new password to continue.',
    ],
  };
  const errorView = error ? (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.error}>
      <Txt variant="supporting" style={{ color: c.danger }}>
        {error}
      </Txt>
      {screen === 'reset' && link('Request a new link', () => go('forgot'))}
      {screen === 'verify' && !email && link('Enter your email again', () => go('signup'))}
    </View>
  ) : null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
          <View style={[s.topbar, screen === 'welcome' && { marginBottom: 0 }]}>
            {screen !== 'welcome' && (
              <BackButton
                disabled={busy}
                onPress={() =>
                  go(
                    screen === 'verify'
                      ? 'signup'
                      : ['forgot', 'reset', 'done'].includes(screen)
                        ? 'signin'
                        : screen === 'sent'
                          ? 'forgot'
                          : 'welcome',
                  )
                }
              />
            )}
            <View style={{ flex: 1 }}>
              <Brand />
            </View>
          </View>
          {screen === 'welcome' ? (
            <>
              <View style={[s.photo, { height: Math.min(280, height * 0.31) }]}>
                <StylistArt pose="fit" decorative />
                <View style={s.photoTag}>
                  <Txt variant="caption" style={{ color: 'white', letterSpacing: 1.5 }}>
                    YOUR STYLE. YOUR MEASUREMENTS.
                  </Txt>
                </View>
              </View>
              <Txt variant="caption" muted style={s.kicker}>
                MADE PERSONAL, FROM THE START
              </Txt>
              <Heading italic="A style of your own.">Seen a look?</Heading>
              <Txt variant="supporting" muted style={s.intro}>
                Bring the looks you love. We’ll help you make them your own.
              </Txt>
              {button('Create an account', () => go('signup'))}
              <View style={{ height: 8 }} />
              {button('I already have an account', () => go('signin'), true)}
              <Txt variant="caption" muted style={s.tiny}>
                Customers and approved tailors, all in one place.
              </Txt>
            </>
          ) : (
            <>
              {['verify', 'sent', 'done'].includes(screen) && illustration(screen === 'done')}
              {['forgot', 'reset'].includes(screen) && (
                <View style={s.mini}>
                  <BrandMark />
                </View>
              )}
              <Txt variant="caption" muted style={s.kicker}>
                {headings[screen][0]}
              </Txt>
              <Heading italic={headings[screen][2]}>{headings[screen][1]}</Heading>
              <Txt variant="supporting" muted style={s.intro}>
                {headings[screen][3]}
              </Txt>
              {['signin', 'signup'].includes(screen) && socialButtons}
              {screen === 'signup' && (
                <Txt variant="caption" muted style={{ marginBottom: 22 }}>
                  Continuing creates or signs into your account. Our{' '}
                  <PolicyLink title="Terms" open={setPolicy} /> and{' '}
                  <PolicyLink title="Privacy Policy" open={setPolicy} /> apply.
                </Txt>
              )}
              {['signin', 'signup', 'forgot', 'reset'].includes(screen) && (
                <View style={{ gap: 16 }}>
                  {screen === 'signup' && field('Full name', name, setName, 'name')}
                  {screen !== 'reset' && field('Email address', email, setEmail, 'email')}
                  {screen !== 'forgot' &&
                    field(
                      screen === 'signup'
                        ? 'Create password'
                        : screen === 'reset'
                          ? 'New password'
                          : 'Password',
                      password,
                      setPassword,
                      'password',
                      screen !== 'signin'
                        ? 'Use at least 12 characters. A memorable phrase works well.'
                        : undefined,
                    )}
                  {screen === 'signin' && (
                    <View style={{ alignItems: 'flex-end', marginVertical: -8 }}>
                      {link('Forgot password?', () => go('forgot'))}
                    </View>
                  )}
                  {errorView}
                  {button(
                    cooldown > 0 && ['signup', 'forgot'].includes(screen)
                      ? `Try again in ${cooldown}s`
                      : screen === 'signin'
                        ? 'Sign in'
                        : screen === 'signup'
                          ? 'Create account'
                          : screen === 'forgot'
                            ? 'Send reset link'
                            : 'Save new password',
                    () => void perform(),
                    false,
                    (screen === 'reset' && !recoveryReady) ||
                      (cooldown > 0 && ['signup', 'forgot'].includes(screen)),
                  )}
                </View>
              )}
              {screen === 'signin' && (
                <>
                  <View style={s.after}>
                    <Txt variant="caption" muted>
                      New to TailorMade?
                    </Txt>
                    {link('Create an account', () => go('signup'))}
                  </View>
                  <View style={s.bottom}>
                    {trust}
                    <View style={s.separator} />
                    <Txt variant="caption" muted style={{ textAlign: 'center' }}>
                      Here to make? Use your approved tailor account.
                    </Txt>
                    <Txt variant="caption" muted style={{ textAlign: 'center' }}>
                      New makers can apply after creating an account.
                    </Txt>
                  </View>
                </>
              )}
              {screen === 'signup' && (
                <>
                  <View style={s.after}>
                    <Txt variant="caption" muted>
                      Already a member?
                    </Txt>
                    {link('Sign in', () => go('signin'))}
                  </View>
                  <View style={s.bottom}>{trust}</View>
                </>
              )}
              {screen === 'forgot' && (
                <>
                  {link('Back to sign in', () => go('signin'))}
                  <View style={s.bottom}>{trust}</View>
                </>
              )}
              {['verify', 'sent'].includes(screen) && (
                <>
                  <View style={s.email}>
                    <Ionicons name="mail-outline" size={17} color={c.muted} />
                    <Txt variant="caption" style={{ fontFamily: fonts.semibold, flexShrink: 1 }}>
                      {email || 'Your account email'}
                    </Txt>
                  </View>
                  {screen === 'verify' ? (
                    <View style={{ gap: 16, marginBottom: 23 }}>
                      {[
                        'Find the TailorMade confirmation email.',
                        'Tap the link, then return to the app.',
                      ].map((text, i) => (
                        <View
                          key={text}
                          style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}
                        >
                          <View style={s.step}>
                            <Txt variant="caption">{i + 1}</Txt>
                          </View>
                          <Txt variant="caption" muted>
                            {text}
                          </Txt>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <View style={{ marginBottom: 24 }}>
                      {box(
                        'Open the link on this device to choose a new password. Check your spam folder if it hasn’t arrived.',
                      )}
                    </View>
                  )}
                  {errorView}
                  {button('Back to sign in', () => go('signin'))}
                  {link(
                    cooldown
                      ? `Resend in ${cooldown}s`
                      : screen === 'verify'
                        ? 'Resend confirmation email'
                        : 'Send another link',
                    () => void perform(true),
                    cooldown > 0,
                  )}
                  {link(
                    screen === 'verify'
                      ? 'Used the wrong email? Change it'
                      : 'Try a different email',
                    () => go(screen === 'verify' ? 'signup' : 'forgot'),
                  )}
                  {screen === 'verify' && (
                    <View style={s.bottom}>
                      <Txt variant="caption" muted style={s.tiny}>
                        Can’t find it? Check spam or junk before resending.
                      </Txt>
                    </View>
                  )}
                </>
              )}
              {screen === 'reset' &&
                box(
                  'This screen opens from your reset email. An expired or invalid link will ask you to request a new one.',
                )}
              {screen === 'done' && (
                <>
                  {button('Back to sign in', () => go('signin'))}
                  {box('Your saved measurements and outfit details are still in your account.')}
                  <View style={s.bottom}>{trust}</View>
                </>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <Sheet open={!!policy} title={policy} onClose={() => setPolicy('')}>
        <Txt variant="supporting" muted>
          The pilot’s reviewed {policy.toLowerCase()} will be published before registration opens.
          Measurements, outfit references and messages remain private; maker access requires
          approval.
        </Txt>
        {button('Done', () => setPolicy(''))}
      </Sheet>
    </SafeAreaView>
  );
}
function PolicyLink({ title, open }: { title: string; open: (s: string) => void }) {
  return (
    <Text
      accessibilityRole="link"
      accessibilityLabel={title}
      onPress={() => open(title)}
      style={{
        fontFamily: fonts.body,
        ...typeScale.caption,
        color: c.ink,
        textDecorationLine: 'underline',
      }}
    >
      {title}
    </Text>
  );
}
const s = StyleSheet.create({
  page: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 26,
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
  },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
    minHeight: 48,
  },
  kicker: { letterSpacing: 1.6, fontFamily: fonts.semibold, marginBottom: 10 },
  intro: { marginTop: 10, marginBottom: 20 },
  button: {
    borderRadius: 13,
    minHeight: 48,
    paddingHorizontal: 15,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 13,
    backgroundColor: c.surface,
    color: c.ink,
    ...typeScale.input,
    fontFamily: fonts.body,
  },
  eye: {
    position: 'absolute',
    right: 2,
    top: 3,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  after: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 15,
  },
  bottom: { marginTop: 20, paddingTop: 8 },
  trust: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  separator: { height: 1, backgroundColor: c.line, marginVertical: 18 },
  photo: {
    height: 280,
    marginVertical: 18,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: c.mint,
  },
  photoTag: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: `${c.ink}55`,
  },
  tiny: { textAlign: 'center', marginTop: 10 },
  illustration: {
    width: 106,
    height: 106,
    borderRadius: 32,
    backgroundColor: c.soft,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 25,
  },
  seal: {
    position: 'absolute',
    right: -5,
    bottom: 4,
    width: 31,
    height: 31,
    borderWidth: 4,
    borderColor: c.bg,
    borderRadius: 16,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mini: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.soft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  email: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: c.line,
    padding: 15,
    borderRadius: 13,
    backgroundColor: c.surface,
    marginBottom: 20,
  },
  helper: { padding: 13, backgroundColor: c.soft, borderRadius: 12, marginTop: 18 },
  step: {
    width: 23,
    height: 23,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  error: {
    padding: 11,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.peach,
    marginVertical: 12,
  },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0005' },
  policy: {
    backgroundColor: c.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    gap: 20,
  },
});
