import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { brandColors as c } from '@tailormade/core';
import { StylistArt } from './StylistArt';
import { StyleLookArt } from './StyleLookArt';
import { Txt } from './ui';
import { useMotionPreference } from './useMotionPreference';
import type { IntroScene, IntroRole } from './onboardingStory';
/** Reference-inspired card choreography. These are story illustrations, never live order state. */
export function OnboardingScene({
  scene,
  role,
  description,
  paused = false,
}: {
  scene: IntroScene;
  role: IntroRole;
  description: string;
  paused?: boolean;
}) {
  const reduced = useMotionPreference() || paused;
  const entry = useRef(new Animated.Value(1)).current;
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    entry.stopAnimation();
    drift.stopAnimation();
    drift.setValue(0);
    entry.setValue(reduced ? 1 : 0);
    if (reduced) return;
    const animation = Animated.spring(entry, {
      toValue: 1,
      damping: 17,
      stiffness: 125,
      mass: 1,
      useNativeDriver: Platform.OS !== 'web',
    });
    const ambience = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
          isInteraction: false,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
          isInteraction: false,
        }),
      ]),
    );
    animation.start();
    ambience.start();
    return () => {
      animation.stop();
      ambience.stop();
    };
  }, [scene, role, reduced]);
  const turn = (degrees: number) =>
    reduced
      ? `${degrees}deg`
      : entry.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${degrees}deg`] });
  const rise = (n: number) =>
    reduced ? 0 : entry.interpolate({ inputRange: [0, 1], outputRange: [n, 0] });
  const Label = ({ children, lime = false }: { children: React.ReactNode; lime?: boolean }) => (
    <View style={[s.label, { backgroundColor: lime ? c.lime : c.surface }]}>
      <Txt variant="caption" style={{ color: c.ink, fontWeight: '700', textAlign: 'center' }}>
        {children}
      </Txt>
    </View>
  );
  return (
    <View
      style={s.scene}
      testID={`intro-scene-${scene}-${reduced ? 'static' : 'animated'}`}
      accessibilityRole="image"
      accessibilityLabel={description}
    >
      <View
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={StyleSheet.absoluteFill}
      >
        <Svg width="100%" height="100%" viewBox="0 0 380 340" style={StyleSheet.absoluteFill}>
          <Circle
            cx={190}
            cy={160}
            r={142}
            fill={
              scene === 'photo-request'
                ? '#8258E0'
                : scene === 'measurements-model'
                  ? '#C7E5D4'
                  : '#F8CCB9'
            }
          />
          <Path
            d="M22 214C79 326 335 314 363 119M38 264C114 340 318 286 345 83"
            stroke={scene === 'photo-request' ? '#B59AEF' : c.surface}
            strokeWidth={1.5}
            fill="none"
            opacity={0.6}
          />
          <Path
            d="m47 46 4 13 13 4-13 4-4 13-4-13-13-4 13-4ZM321 267l3 10 10 3-10 3-3 10-3-10-10-3 10-3Z"
            fill={scene === 'photo-request' ? c.lime : c.accent}
          />
        </Svg>
        {scene === 'photo-request' ? (
          <>
            <Animated.View
              style={[
                s.card,
                s.leftCard,
                {
                  backgroundColor: c.peach,
                  transform: [{ translateY: rise(40) }, { rotate: turn(-15) }],
                },
              ]}
            >
              <StyleLookArt kind="dress" />
              <View style={s.cardCaption}>
                <Txt variant="caption" style={s.caption}>
                  A LITTLE INSPO
                </Txt>
              </View>
            </Animated.View>
            <Animated.View
              style={[
                s.card,
                s.rightCard,
                {
                  backgroundColor: c.mint,
                  transform: [{ translateY: rise(60) }, { rotate: turn(14) }],
                },
              ]}
            >
              <StyleLookArt kind="shirt" />
            </Animated.View>
            <Animated.View
              style={[
                s.card,
                s.photoCard,
                {
                  opacity: reduced
                    ? 1
                    : entry.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
                  transform: [{ translateY: rise(25) }, { rotate: turn(-3) }],
                },
              ]}
            >
              <View style={[s.photo, { backgroundColor: c.soft, padding: 4 }]}>
                <StylistArt pose={role === 'tailor' ? 'maker' : 'stylist'} decorative />
              </View>
              <View style={s.photoCaption}>
                <Txt variant="caption" style={s.caption}>
                  {role === 'customer' ? 'YOUR NEXT FAVOURITE' : 'GOOD CRAFT STARTS HERE'}
                </Txt>
              </View>
            </Animated.View>
            <Animated.View
              testID="intro-ambient-label"
              style={[
                s.floatingBottom,
                {
                  transform: [
                    {
                      translateY: reduced
                        ? 0
                        : drift.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }),
                    },
                    { rotate: '-5deg' },
                  ],
                },
              ]}
            >
              <Label lime>
                {role === 'customer'
                  ? 'Find it. Make it. Love it.'
                  : 'Your craft. A little more space.'}
              </Label>
            </Animated.View>
          </>
        ) : scene === 'measurements-model' ? (
          <>
            <Animated.View
              style={[
                s.card,
                s.modelStory,
                {
                  backgroundColor: c.surface,
                  transform: [{ translateY: rise(30) }, { rotate: turn(-8) }],
                },
              ]}
            >
              <StylistArt pose="fit" decorative />
            </Animated.View>
            <Animated.View
              style={[
                s.card,
                s.garmentStory,
                {
                  backgroundColor: c.soft,
                  transform: [{ translateY: rise(55) }, { rotate: turn(10) }],
                },
              ]}
            >
              <StyleLookArt kind="dress" />
            </Animated.View>
            <View style={s.floatingTop}>
              <Label>
                {role === 'customer' ? 'Your fit. Your details.' : 'Every little detail, together.'}
              </Label>
            </View>
            <Animated.View
              testID="intro-ambient-label"
              style={[
                s.floatingBottom,
                {
                  transform: [
                    {
                      translateY: reduced
                        ? 0
                        : drift.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }),
                    },
                  ],
                },
              ]}
            >
              <Label lime>{role === 'customer' ? 'A little more you.' : 'Made with care.'}</Label>
            </Animated.View>
            <Svg width="100%" height="100%" viewBox="0 0 380 340" style={StyleSheet.absoluteFill}>
              <Path
                d="M64 260C84 194 318 270 310 164"
                fill="none"
                stroke={c.accent}
                strokeWidth={3}
                strokeDasharray="7 7"
              />
              <Circle cx={310} cy={164} r={6} fill={c.accent} />
            </Svg>
          </>
        ) : (
          <>
            <Animated.View
              style={[
                s.card,
                s.finishCard,
                {
                  backgroundColor: c.surface,
                  transform: [{ translateY: rise(40) }, { rotate: turn(-5) }],
                },
              ]}
            >
              <View style={s.finishArt}>
                <StylistArt pose={role === 'tailor' ? 'maker' : 'stylist'} decorative />
              </View>
              <View style={s.finishLabel}>
                <Txt variant="caption" style={{ fontWeight: '700', color: c.ink }}>
                  THE NEXT CHAPTER OF YOUR STYLE
                </Txt>
              </View>
            </Animated.View>
            <View style={[s.floatingTop, { left: '1%', right: undefined, top: '17%' }]}>
              <Label>{role === 'customer' ? 'Your idea' : 'Your brief'}</Label>
            </View>
            <View
              style={{
                position: 'absolute',
                right: '1%',
                top: '51%',
                transform: [{ rotate: '7deg' }],
              }}
            >
              <Label lime>{role === 'customer' ? 'Your choice' : 'Your craft'}</Label>
            </View>
            <View style={s.floatingBottom}>
              <Label>
                {role === 'customer'
                  ? 'Good things, in good hands.'
                  : 'Good work, clearly recorded.'}
              </Label>
            </View>
          </>
        )}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  scene: { width: '100%', height: '100%', maxWidth: 440, alignSelf: 'center' },
  card: {
    position: 'absolute',
    borderRadius: 25,
    overflow: 'hidden',
    borderWidth: 5,
    borderColor: c.surface,
  },
  leftCard: { width: '42%', height: '69%', left: '3%', top: '17%' },
  rightCard: { width: '42%', height: '70%', right: '2%', top: '14%' },
  photoCard: { width: '53%', height: '85%', left: '24%', top: '2%', backgroundColor: c.surface },
  photo: { width: '100%', height: '86%', borderRadius: 18 },
  photoCaption: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  caption: { fontSize: 8, lineHeight: 12, fontWeight: '700', letterSpacing: 0.7, color: c.ink },
  cardCaption: { position: 'absolute', bottom: 5, width: '100%', alignItems: 'center' },
  label: {
    borderRadius: 40,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderWidth: 2,
    borderColor: c.surface,
  },
  floatingTop: { position: 'absolute', right: 0, top: '4%', transform: [{ rotate: '6deg' }] },
  floatingBottom: {
    position: 'absolute',
    bottom: '1%',
    left: '9%',
    transform: [{ rotate: '-4deg' }],
  },
  modelStory: { width: '84%', height: '84%', left: '8%', top: '8%' },
  garmentStory: { width: '28%', height: '42%', right: '-1%', top: '51%' },
  finishCard: { width: '66%', height: '87%', left: '18%', top: '3%' },
  finishArt: { width: '100%', height: '85%', backgroundColor: c.soft, borderRadius: 20 },
  finishLabel: { padding: 10, alignItems: 'center' },
});
