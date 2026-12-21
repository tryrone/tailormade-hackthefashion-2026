import { ProfileSetup } from './ProfileSetup';
import { Onboarding, useOnboarding } from './Onboarding';
import React from 'react';
import { BrandLoader } from './BrandLoader';
import { Redirect, router } from 'expo-router';
import { useApp } from './state';
import { Brand, Button, Card, Heading, Notice, Page, Txt } from './ui';
export function Gate({ children }: { children: React.ReactNode }) {
  const { data, error, loading, session, authReady, exit, refresh, demo } = useApp();
  const onboarding = useOnboarding();
  const role = data?.role === 'tailor' ? 'tailor' : 'customer';
  if (!authReady || !onboarding.ready) return <BrandLoader />;
  if (
    (!data && !session && !onboarding.seen.customer) ||
    (data?.role === 'tailor' && !onboarding.seen.tailor)
  )
    return (
      <Onboarding
        role={role}
        onStart={() => {
          void onboarding.finish(role);
          if (role === 'customer') router.replace('/auth?entry=signup');
        }}
        onSignIn={() => {
          void onboarding.finish(role);
          router.replace('/auth?entry=signin');
        }}
        onDone={() => {
          void onboarding.finish(role);
          if (!session && !data) router.replace('/auth?entry=signin');
        }}
      />
    );
  if (!data && !session) return <Redirect href="/auth?entry=signin" />;
  if (!data && session && (loading || !error)) return <BrandLoader />;
  if (!data)
    return (
      <Page>
        <Brand />
        <Heading>A good fit starts with you.</Heading>
        <Txt muted>Your inspiration. Your measurements. A maker who brings them together.</Txt>
        {Boolean(error) && <Notice error>{error}</Notice>}
        <Card>
          <Txt>
            {loading
              ? 'Opening your studio…'
              : 'Your workspace is unavailable. Check your connection or account access.'}
          </Txt>
          <Button secondary title="Retry connection" onPress={refresh} />
          <Button secondary title="Sign out" onPress={exit} />
        </Card>
      </Page>
    );
  if (!demo && !['male', 'female'].includes(data.profile.gender || '')) return <ProfileSetup />;
  return <>{children}</>;
}
