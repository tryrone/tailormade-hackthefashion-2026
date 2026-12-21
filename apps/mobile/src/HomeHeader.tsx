import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Brand, Txt, light as c } from './ui';
import { Icon } from './Icon';
import { MotionPressable } from './MotionFeedback';

/** Keep the two utility actions together, rather than floating Help beside the wordmark. */
export function HomeHeader({ studio = false, unread = 0 }: { studio?: boolean; unread?: number }) {
  return (
    <View
      testID="home-header"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: 12,
        rowGap: 8,
        marginBottom: 20,
      }}
    >
      <View style={{ flexShrink: 1, maxWidth: '100%' }}>
        <Brand />
        {studio && (
          <Txt muted variant="caption" style={{ paddingLeft: 33 }}>
            Studio
          </Txt>
        )}
      </View>
      <View
        testID="home-header-actions"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' }}
      >
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Help"
          accessibilityHint={studio ? 'Help with your tailoring work' : 'Help using TailorMade'}
          onPress={() => router.push(studio ? '/help?guide=tailor-jobs' : '/help')}
          style={({ pressed }) => ({
            minHeight: 48,
            minWidth: 60,
            paddingHorizontal: 14,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: c.line,
            backgroundColor: c.surface,
            opacity: pressed ? 0.75 : 1,
            justifyContent: 'center',
            alignItems: 'center',
          })}
        >
          <Txt variant="supporting" style={{ fontWeight: '600' }}>
            Help
          </Txt>
        </MotionPressable>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="View updates"
          accessibilityHint={unread ? `${unread} unread updates` : 'No unread updates'}
          onPress={() => router.push('/notifications')}
          style={({ pressed }) => ({
            width: 48,
            height: 48,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: c.line,
            backgroundColor: c.surface,
            opacity: pressed ? 0.75 : 1,
            alignItems: 'center',
            justifyContent: 'center',
          })}
        >
          <Icon name="notification" size={21} color={c.ink} />
          {unread > 0 && (
            <View
              accessible={false}
              testID="home-unread-dot"
              style={{
                position: 'absolute',
                top: 8,
                right: 8,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: c.accent,
              }}
            />
          )}
        </MotionPressable>
      </View>
    </View>
  );
}
