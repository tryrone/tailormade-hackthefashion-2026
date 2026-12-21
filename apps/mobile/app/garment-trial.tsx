import React from 'react';
import { Redirect } from 'expo-router';

export default function GarmentTrialRoute() {
  // Keep trial dependencies inside this branch so Metro excludes them from release bundles.
  if (__DEV__) {
    const { default: GarmentTrial } = require('../src/dev/routes/GarmentTrial');
    return <GarmentTrial />;
  }
  return <Redirect href="/auth?entry=signin" />;
}
