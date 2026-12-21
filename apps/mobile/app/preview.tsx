import React from 'react';
import { Redirect } from 'expo-router';

export default function PreviewRoute() {
  // Keep trial dependencies inside this branch so Metro excludes them from release bundles.
  if (__DEV__) {
    const { default: Preview } = require('../src/dev/routes/Preview');
    return <Preview />;
  }
  return <Redirect href="/auth?entry=signin" />;
}
