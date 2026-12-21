import React from 'react';
import { Redirect } from 'expo-router';

export default function WardrobeTrialRoute() {
  // Keep trial dependencies inside this branch so Metro excludes them from release bundles.
  if (__DEV__) {
    const { default: WardrobeTrial } = require('../src/dev/routes/WardrobeTrial');
    return <WardrobeTrial />;
  }
  return <Redirect href="/auth?entry=signin" />;
}
