import React from 'react';
import { Redirect } from 'expo-router';

export default function ReferenceStyleTrialRoute() {
  // Keep trial dependencies inside this branch so Metro excludes them from release bundles.
  if (__DEV__) {
    const { default: ReferenceStyleTrial } = require('../src/dev/routes/ReferenceStyleTrial');
    return <ReferenceStyleTrial />;
  }
  return <Redirect href="/auth?entry=signin" />;
}
