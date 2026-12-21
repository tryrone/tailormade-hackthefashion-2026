import React from 'react';
import { ScrollView, View } from 'react-native';
import { FullscreenModal } from './FullscreenModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OutfitRow } from './OutfitUI';
import { light as c } from './ui';
export function OutfitViewer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <FullscreenModal visible={open} onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            padding: 16,
            gap: 16,
            maxWidth: 720,
            width: '100%',
            alignSelf: 'center',
          }}
        >
          <OutfitRow title="Close preview" icon="close" onPress={onClose} />
          <View style={{ gap: 16 }}>{children}</View>
        </ScrollView>
      </SafeAreaView>
    </FullscreenModal>
  );
}
