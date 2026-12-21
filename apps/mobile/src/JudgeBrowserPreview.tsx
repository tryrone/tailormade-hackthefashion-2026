import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, TextInput, View } from 'react-native';
import * as Picker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { client } from './client';
import { SelectedClothsyPanel } from './SelectedClothsyPanel';
import { useApp } from './state';
import { Button, Notice, Txt, light as c } from './ui';
type Photo = { uri: string; width: number; height: number };

export function JudgeBrowserPreview() {
  const { session, data, authReady } = useApp();
  const [accessUser, setAccessUser] = useState('');
  const [checking, setChecking] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState<Photo>();
  const [quote, setQuote] = useState(false);
  const [portrait, setPortrait] = useState('');
  const user = session?.user.id;
  const enabled = !!user && user === accessUser;
  useEffect(() => {
    let current = true;
    setAccessUser('');
    setPhoto(undefined);
    setQuote(false);
    if (!user) {
      setChecking(false);
      return;
    }
    setChecking(true);
    void client.functions
      .invoke('clothsy-selected', { body: { action: 'judge_access' } })
      .then(({ data: result, error: failure }) => {
        if (!current) return;
        if (!failure && result?.status === 'judge_access') {
          setAccessUser(user);
        } else {
          setError('This preview requires the competition judge account.');
          void client.auth.signOut({ scope: 'local' });
        }
      })
      .catch(() => {
        if (current) setError('Could not verify your judge access. Refresh and try again.');
      })
      .finally(() => {
        if (current) setChecking(false);
      });
    return () => {
      current = false;
    };
  }, [user]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch('/judge-stock-avatar.png', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png'))
          throw new Error('Missing synthetic model portrait');
        const blob = await response.blob();
        if (blob.size > 1_500_000) throw new Error('Unexpected synthetic model size');
        const reader = new FileReader();
        reader.onload = () => {
          if (!controller.signal.aborted && typeof reader.result === 'string')
            setPortrait(reader.result);
        };
        reader.onerror = () => {
          if (!controller.signal.aborted)
            setError('Could not load the standard model. Refresh and try again.');
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not load the standard model. Refresh and try again.');
      });
    return () => controller.abort();
  }, [enabled]);
  const signIn = async () => {
    if (pending || !email.trim() || !password) return;
    setError('');
    setPending(true);
    try {
      const { error: failure } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      setPassword('');
      if (failure)
        setError('Sign-in failed. Check the judge credentials shared with your invitation.');
    } catch {
      setError('Could not reach the staging sign-in service. Try again.');
    } finally {
      setPending(false);
    }
  };
  const choose = async () => {
    setError('');
    try {
      const picked = await Picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.95,
      });
      if (!picked.canceled && picked.assets[0]) {
        setPhoto(picked.assets[0]);
        setQuote(false);
      }
    } catch {
      setError('Could not open the image. Choose a PNG or JPEG you have permission to use.');
    }
  };
  const input = {
    borderWidth: 1,
    borderColor: c.line,
    color: c.ink,
    padding: 13,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: c.surface,
  } as const;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22 }}>
        <View style={{ gap: 14, width: '100%', maxWidth: 540, alignSelf: 'center' }}>
          <Txt variant="caption" muted>
            HACKTHEFASHION · JUDGE PREVIEW
          </Txt>
          <Txt accessibilityRole="header" variant="section">
            TailorMade
          </Txt>
          <Txt muted>
            Try one garment on a standard TailorMade model, then preview how it carries into a
            tailor quote.
          </Txt>
          {error ? <Notice>{error}</Notice> : null}
          {!authReady || checking || (enabled && !data) ? (
            <ActivityIndicator />
          ) : enabled ? (
            <>
              <Notice>
                This browser demo uses the same live Clothsy integration as the iPhone app. The
                model is a pre-rendered standard TailorMade avatar, not a model fitted from your
                measurements. No orders or payments can be placed here.
              </Notice>
              <Txt variant="supporting">
                Use our synthetic sample dress, or choose a photo of one garment you have permission
                to use.
              </Txt>
              <Button
                title="Use the sample dress"
                onPress={() => {
                  setPhoto({
                    uri: new URL('/judge-sample-dress.jpg', window.location.origin).href,
                    width: 406,
                    height: 797,
                  });
                  setQuote(false);
                }}
              />
              <Button
                title={photo ? 'Choose a different garment' : 'Choose a garment photo'}
                onPress={() => void choose()}
              />
              {photo ? (
                <>
                  <Image
                    source={{ uri: photo.uri }}
                    resizeMode="contain"
                    accessibilityLabel="Selected garment photo"
                    style={{ height: 170, borderRadius: 12, backgroundColor: c.soft }}
                  />
                  {portrait ? (
                    <SelectedClothsyPanel
                      key={photo.uri}
                      image={photo}
                      initialKind={photo.uri.endsWith('/judge-sample-dress.jpg') ? 'dress' : 'top'}
                      busy={false}
                      browserStandardPortrait={portrait}
                      onQuote={() => setQuote(true)}
                    />
                  ) : (
                    <ActivityIndicator />
                  )}
                  {quote ? (
                    <View
                      accessibilityLiveRegion="polite"
                      style={{ gap: 8, padding: 16, borderRadius: 16, backgroundColor: c.soft }}
                    >
                      <Txt variant="supporting" style={{ fontWeight: 'bold' }}>
                        Tailor quote preview
                      </Txt>
                      <Txt>
                        The original reference stays with the request. In the iPhone app, the next
                        step is to add tailoring preferences and a budget before sending it.
                      </Txt>
                      <Txt muted>No quote was submitted in this demo.</Txt>
                    </View>
                  ) : null}
                </>
              ) : null}
              <Button
                title="Sign out"
                secondary
                onPress={() => void client.auth.signOut({ scope: 'local' })}
              />
            </>
          ) : (
            <>
              <TextInput
                accessibilityLabel="Judge email"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="Judge email"
                value={email}
                style={input}
              />
              <TextInput
                accessibilityLabel="Judge password"
                autoComplete="current-password"
                onChangeText={setPassword}
                onSubmitEditing={() => void signIn()}
                placeholder="Judge password"
                secureTextEntry
                value={password}
                style={input}
              />
              <Button
                title={pending ? 'Signing in…' : 'Sign in as judge'}
                disabled={pending}
                onPress={() => void signIn()}
              />
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
