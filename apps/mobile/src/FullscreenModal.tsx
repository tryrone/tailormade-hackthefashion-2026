import { brandColors } from '@tailormade/core';
import React from 'react';
import { Modal, type ModalProps } from 'react-native';
import { HeaderShownContext } from '@react-navigation/elements';
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
} from 'react-native-safe-area-context';
import { TabContentContext } from './TabContentContext';
import { useMotionPreference } from './useMotionPreference';

/** A fullscreen presentation owns its safe area, not the screen underneath it. */
export function FullscreenModal({
  visible = true,
  onRequestClose,
  onShow,
  testID,
  animationType = 'fade',
  children,
}: {
  visible?: boolean;
  onRequestClose: () => void;
  onShow?: ModalProps['onShow'];
  testID?: string;
  animationType?: ModalProps['animationType'];
  children: React.ReactNode;
}) {
  const reduced = useMotionPreference();
  return (
    <Modal
      visible={visible}
      onRequestClose={onRequestClose}
      onShow={onShow}
      testID={testID}
      presentationStyle="fullScreen"
      supportedOrientations={[
        'portrait',
        'portrait-upside-down',
        'landscape-left',
        'landscape-right',
      ]}
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduced ? 'none' : animationType}
    >
      <HeaderShownContext.Provider value={false}>
        <TabContentContext.Provider value={false}>
          {/* Do not seed with the underlying screen or initialWindowMetrics: either may be
              stale after rotation or have its header inset consumed. With null parents the
              provider waits for this modal's first measurement before revealing controls.
              This boundary measures only; Page/SafeAreaView applies each inset once. */}
          <SafeAreaFrameContext.Provider value={null}>
            <SafeAreaInsetsContext.Provider value={null}>
              <SafeAreaProvider
                style={{ flex: 1, backgroundColor: brandColors.bg }}
                accessibilityViewIsModal
                onAccessibilityEscape={onRequestClose}
              >
                {children}
              </SafeAreaProvider>
            </SafeAreaInsetsContext.Provider>
          </SafeAreaFrameContext.Provider>
        </TabContentContext.Provider>
      </HeaderShownContext.Provider>
    </Modal>
  );
}
