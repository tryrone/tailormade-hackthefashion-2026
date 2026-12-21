import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { completeSocialAuth } from '../src/socialAuth';
import { Brand, Button, Heading, Notice, Page, Txt } from '../src/ui';
export default function AuthCallback() {
  const url = Linking.useURL();
  const [error, setError] = useState('');
  useEffect(() => {
    const target = Platform.OS === 'web' ? window.location.href : url;
    if (!target) return;
    let mounted = true;
    void completeSocialAuth(target)
      .then(() => {
        if (mounted) router.replace('/');
      })
      .catch((e) => {
        if (mounted) setError(e instanceof Error ? e.message : 'Sign-in could not be completed.');
      });
    return () => {
      mounted = false;
    };
  }, [url]);
  return (
    <Page>
      <Brand />
      <Heading>{error ? 'Let’s try again.' : 'Opening your account…'}</Heading>
      {error ? (
        <>
          <Notice error>{error}</Notice>
          <Button
            icon="back"
            title="Back to sign in"
            onPress={() => router.replace('/auth?entry=signin')}
          />
        </>
      ) : (
        <Txt muted>Finishing your secure sign-in.</Txt>
      )}
    </Page>
  );
}
