import { navigationIconAssets } from './navigationIconAssets';
import React, { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { brandColors } from '@tailormade/core';
import { useApp } from './state';
import { useActiveTask } from './TaskNavigation';
/** UIKit owns the tab bar, including real Liquid Glass on iOS 26+. */
export default function AppTabs() {
  const maker = useApp().data?.role === 'tailor';
  const task = useActiveTask();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return (
    <NativeTabs
      key={maker ? 'maker' : 'customer'}
      tintColor={brandColors.accent}
      iconColor={{ default: brandColors.muted, selected: brandColors.accent }}
      hidden={task || keyboard}
      minimizeBehavior="never"
    >
      <NativeTabs.Trigger
        name="index"
        disableAutomaticContentInsets
        contentStyle={{ backgroundColor: brandColors.bg }}
      >
        <NativeTabs.Trigger.Label>{maker ? 'Today' : 'Home'}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={navigationIconAssets.index} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="discover"
        hidden={maker}
        disableAutomaticContentInsets
        contentStyle={{ backgroundColor: brandColors.bg }}
      >
        <NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={navigationIconAssets.discover} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="measurements"
        hidden={maker}
        disableAutomaticContentInsets
        contentStyle={{ backgroundColor: brandColors.bg }}
      >
        <NativeTabs.Trigger.Label>My fit</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={navigationIconAssets.measurements} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="orders"
        disableAutomaticContentInsets
        contentStyle={{ backgroundColor: brandColors.bg }}
      >
        <NativeTabs.Trigger.Label>{maker ? 'Jobs' : 'Orders'}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={navigationIconAssets.orders} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="earnings"
        hidden={!maker}
        disableAutomaticContentInsets
        contentStyle={{ backgroundColor: brandColors.bg }}
      >
        <NativeTabs.Trigger.Label>Money</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={navigationIconAssets.earnings} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="account"
        disableAutomaticContentInsets
        contentStyle={{ backgroundColor: brandColors.bg }}
      >
        <NativeTabs.Trigger.Label>{maker ? 'Account' : 'Me'}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={navigationIconAssets.account} renderingMode="template" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
