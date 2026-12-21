import { brandColors } from '@tailormade/core';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import type { GlassViewProps } from 'expo-glass-effect';
import { tabBarMaterial, type TabBarMaterial } from './tabBarAppearance';

// Older binaries/OS versions may lack this native module. Never make a visual enhancement a crash.
let NativeGlass: React.ComponentType<GlassViewProps> | null = null;
if (Platform.OS === 'ios') {
  try {
    const glass = require('expo-glass-effect') as typeof import('expo-glass-effect');
    if (glass.isLiquidGlassAvailable() && glass.isGlassEffectAPIAvailable())
      NativeGlass = glass.GlassView;
  } catch {
    /* Use the existing native blur on unsupported binaries. */
  }
}
export function currentTabBarMaterial(reduceTransparency: boolean): TabBarMaterial {
  return tabBarMaterial(Platform.OS, reduceTransparency, Boolean(NativeGlass));
}
export function TabBarSurface({
  material,
  target,
}: {
  material: TabBarMaterial;
  target: React.RefObject<View | null> | undefined;
}) {
  if (Platform.OS === 'web' || material === 'solid')
    return (
      <View
        testID="tab-surface-paper"
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: brandColors.surface }]}
      />
    );
  if (material === 'liquid-glass' && NativeGlass)
    return (
      <NativeGlass
        pointerEvents="none"
        glassEffectStyle="regular"
        colorScheme="light"
        isInteractive={false}
        style={[StyleSheet.absoluteFill, { borderRadius: 34 }]}
      />
    );
  return (
    <>
      <BlurView
        pointerEvents="none"
        tint={Platform.OS === 'ios' ? 'systemUltraThinMaterialLight' : 'light'}
        intensity={60}
        blurTarget={target}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={StyleSheet.absoluteFill}
      />
      {/* A light wash, not the previous 80% opaque panel hiding the material underneath. */}
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,253,249,0.16)' }]}
      />
    </>
  );
}
