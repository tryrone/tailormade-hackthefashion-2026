import React from 'react';
import { Easing } from 'react-native';
import { Tabs } from 'expo-router';
import { motion, motionCurve } from './motion';
import { useMotionPreference } from './useMotionPreference';
import { useApp } from './state';
import { FloatingTabBar, TabBlurTarget } from './FloatingTabBar';
/** Floating navigation for web and Android. iOS resolves AppTabs.ios.tsx. */
export default function AppTabs() {
  const reduced = useMotionPreference();
  const maker = useApp().data?.role === 'tailor';
  return (
    <TabBlurTarget>
      <Tabs
        tabBar={(props) => <FloatingTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          animation: reduced ? 'none' : 'shift',
          transitionSpec: {
            animation: 'timing',
            config: {
              duration: reduced ? 0 : motion.tab,
              easing: Easing.bezier(...motionCurve),
            },
          },
        }}
      >
        {(['index', 'discover', 'measurements', 'orders', 'earnings', 'account'] as const).map(
          (name, i) => (
            <Tabs.Screen
              key={name}
              name={name}
              options={{
                title: (maker
                  ? ['Today', 'Explore', 'My fit', 'Jobs', 'Money', 'Account']
                  : ['Home', 'Explore', 'My fit', 'Orders', 'Earnings', 'Me'])[i],
                href:
                  ((name === 'measurements' || name === 'discover') && maker) ||
                  (name === 'earnings' && !maker)
                    ? null
                    : undefined,
              }}
            />
          ),
        )}
      </Tabs>
    </TabBlurTarget>
  );
}
