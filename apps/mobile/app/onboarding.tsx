import React from 'react';
import { router } from 'expo-router';
import { Onboarding } from '../src/Onboarding';
import { useApp } from '../src/state';
export default function Replay() {
  const { data } = useApp();
  return (
    <Onboarding
      role={data?.role === 'tailor' ? 'tailor' : 'customer'}
      onDone={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
