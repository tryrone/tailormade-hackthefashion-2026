import React from 'react';
import { View } from 'react-native';
import { BrandMark } from './BrandMark';
import { LoadingLoop } from './LoadingLoop';
import { useMotionPreference } from './useMotionPreference';

export function LoadingArtwork() {
  const reduced = useMotionPreference();
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: 128, height: 128, alignItems: 'center', justifyContent: 'center' }}
    >
      {!reduced && <LoadingLoop />}
      <BrandMark size={58} />
    </View>
  );
}
