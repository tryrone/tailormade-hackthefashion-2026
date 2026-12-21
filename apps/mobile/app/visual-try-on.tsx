import React from 'react';
import { Redirect } from 'expo-router';

export default function VisualTryOnRoute() {
  // Keep trial dependencies inside this branch so Metro excludes them from release bundles.
  if (__DEV__) {
    const { default: VisualTryOn } = require('../src/dev/routes/VisualTryOn');
    return <VisualTryOn />;
  }
  return <Redirect href="/auth?entry=signin" />;
}
