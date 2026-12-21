import React, { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FullscreenModal } from './FullscreenModal';
import { usePathname } from 'expo-router';
import { useApp } from './state';
import { Button, Txt, usePalette } from './ui';
import { LoadingArtwork } from './LoadingArtwork';
import { submissionLoading } from './submissionLoading';

const hidden = () => null;

export function SubmissionLoader() {
  const c = usePalette();
  const { session, data, demo } = useApp();
  const path = usePathname();
  const owner = session?.user.id ?? data?.profile.id;
  const submission = useSyncExternalStore(
    submissionLoading.subscribe,
    submissionLoading.getSnapshot,
    hidden,
  );
  const [shown, setShown] = useState<typeof submission>(null);
  const [returnable, setReturnable] = useState<typeof submission>(null);
  const [dismissed, setDismissed] = useState<typeof submission>(null);

  useLayoutEffect(() => {
    submissionLoading.clear();
    return () => submissionLoading.clear();
  }, [path, owner, demo]);

  useEffect(() => {
    if (!submission) return;
    const elapsed = Date.now() - submission.startedAt;
    const show = setTimeout(() => setShown(submission), Math.max(0, 250 - elapsed));
    const allowReturn = setTimeout(() => setReturnable(submission), Math.max(0, 15000 - elapsed));
    return () => {
      clearTimeout(show);
      clearTimeout(allowReturn);
    };
  }, [submission]);

  const visible = !!submission && shown === submission && dismissed !== submission;
  const canReturn = !!submission && returnable === submission;

  const dismiss = () => {
    if (canReturn) setDismissed(submission);
  };

  if (!visible) return null;
  return (
    <FullscreenModal
      testID="submission-loading"
      animationType="none"
      onRequestClose={dismiss}
      onShow={() => {
        if (Platform.OS !== 'web' && submission)
          AccessibilityInfo.announceForAccessibility(submission.label);
      }}
    >
      <SafeAreaView
        accessibilityViewIsModal
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 28,
          gap: 22,
          backgroundColor: c.bg,
        }}
      >
        <LoadingArtwork />
        <Txt
          variant="title"
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={{ textAlign: 'center' }}
        >
          {submission?.label}
        </Txt>
        {canReturn && <Button secondary title="Return to screen" onPress={dismiss} />}
      </SafeAreaView>
    </FullscreenModal>
  );
}
