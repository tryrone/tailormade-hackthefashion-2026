import React, { useId, useLayoutEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Defs,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Ellipse,
} from 'react-native-svg';
import { brandColors, madeTogetherFold, madeTogetherPath } from '@tailormade/core';
import { fonts } from './typography';
import type { WelcomeArtFrame } from './LaunchPresentation';
import { LaunchMotionView, type LaunchKeyframes, type LaunchPlayback } from './LaunchMotion';

// The fabric is drawn once. Transforming the finished shape avoids rebuilding SVG
// geometry on every frame (and keeps the curve stable on the native renderer).
const openFabric =
  'M-119 92C-12 118 100 63 219 92C205 118 221 141 205 158C91 137 -14 186 -115 153C-99 130 -122 111 -119 92Z';
const glowFrames: LaunchKeyframes = {
  '0%': { opacity: 0, transform: [{ scale: 0.55 }] },
  '12%': { opacity: 0, transform: [{ scale: 0.55 }] },
  '50%': { opacity: 1 },
  '70%': { transform: [{ scale: 1 }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }] },
};
const logoFrames: LaunchKeyframes = {
  '0%': { opacity: 1 },
  '15%': { opacity: 1 },
  '36%': { opacity: 0 },
  '100%': { opacity: 0 },
};
const fabricFrames: LaunchKeyframes = {
  '0%': { opacity: 0, transform: [{ scaleX: 0.06 }, { scaleY: 0.08 }, { rotate: '-4deg' }] },
  '18%': { opacity: 0, transform: [{ scaleX: 0.06 }, { scaleY: 0.08 }, { rotate: '-4deg' }] },
  '28%': { opacity: 1 },
  '58%': { transform: [{ scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }] },
  '100%': { opacity: 1, transform: [{ scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }] },
};
const cards = (
  [
    {
      kind: 'shirt',
      title: 'Everyday ease',
      left: 27,
      top: 52,
      angle: -13,
      start: 38,
      bg: '#EDF4EF',
    },
    {
      kind: 'set',
      title: 'Your signature',
      left: 185,
      top: 52,
      angle: 12,
      start: 46,
      bg: '#FFF0E7',
    },
    {
      kind: 'dress',
      title: 'A little occasion',
      left: 106,
      top: 23,
      angle: -2,
      start: 54,
      bg: '#F0E9FA',
    },
  ] as const
).map((card) => {
  const from = [{ translateY: 114 }, { scale: 0.6 }, { rotate: '0deg' as const }];
  const to = [{ translateY: 0 }, { scale: 1 }, { rotate: `${card.angle}deg` as const }];
  const frames: LaunchKeyframes = {
    '0%': { opacity: 0, transform: from },
    [`${card.start}%`]: { opacity: 0, transform: from },
    [`${card.start + 13}%`]: { opacity: 1 },
    [`${card.start + 28}%`]: { transform: to },
    '100%': { opacity: 1, transform: to },
  };
  return { ...card, frames };
});

function Garment({ kind }: { kind: 'shirt' | 'dress' | 'set' }) {
  return (
    <Svg width={88} height={116} viewBox="0 0 100 130">
      <Ellipse cx={50} cy={119} rx={29} ry={4} fill="#332646" opacity={0.07} />
      {kind === 'dress' ? (
        <>
          <Path
            d="M36 13L29 26L39 44L23 111Q50 122 77 111L61 44L71 26L64 13L57 19H43Z"
            fill="#7750AA"
          />
          <Path
            d="M43 19Q50 30 57 19M39 44Q50 49 61 44M43 54L36 108M57 54L64 108"
            fill="none"
            stroke="#B89AD9"
            strokeWidth={2}
          />
          <Path d="M38 13L43 19M62 13L57 19" stroke="#4A306F" strokeWidth={3} />
        </>
      ) : kind === 'shirt' ? (
        <>
          <Path
            d="M33 23L16 36L24 58L33 53V106Q50 111 67 106V53L76 58L84 36L67 23L57 19H43Z"
            fill="#B9CEC1"
          />
          <Path
            d="M43 19L50 31L40 39L33 23M57 19L50 31L60 39L67 23M50 32V107M57 48H64V59H57Z"
            fill="none"
            stroke="#698F80"
            strokeWidth={1.7}
          />
          <Path
            d="M54 45V47M54 58V60M54 71V73M54 84V86"
            stroke="#4C7666"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <Path
            d="M33 17L18 31L27 51L35 45L32 67Q50 72 68 67L65 45L73 51L82 31L67 17L57 14Q50 25 43 14Z"
            fill="#D99572"
          />
          <Path d="M35 73L30 113L46 115L50 88L54 115L70 113L65 73Z" fill="#C17C5C" />
          <Path
            d="M43 14Q50 29 57 14M35 60Q50 64 65 60M50 75V87"
            fill="none"
            stroke="#F5C5A4"
            strokeWidth={2}
          />
        </>
      )}
    </Svg>
  );
}

/** Original decorative artwork; cards do not represent saved outfits or live orders. */
export function FabricReveal({
  playback,
  width = 320,
  onFrame,
}: {
  playback?: LaunchPlayback;
  width?: number;
  onFrame?: (frame: WelcomeArtFrame) => void;
}) {
  const ref = useRef<View>(null);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const glowId = `${id}-glow`;
  const peachId = `${id}-peach`;
  const measure = () => {
    if (onFrame)
      ref.current?.measureInWindow((x, y, w, h) => onFrame({ x, y, width: w, height: h }));
  };
  useLayoutEffect(() => {
    if (!onFrame) return;
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  });
  const scale = width / 320;
  const height = 280 * scale;
  return (
    <View
      ref={ref}
      testID="fabric-reveal"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      onLayout={measure}
      style={{ width, height }}
    >
      <View
        style={{
          position: 'absolute',
          width: 320,
          height: 280,
          left: (width - 320) / 2,
          top: (height - 280) / 2,
          transform: [{ scale }],
        }}
      >
        <LaunchMotionView
          playback={playback}
          frames={glowFrames}
          rasterize
          style={StyleSheet.absoluteFill}
        >
          <Svg width={320} height={280} viewBox="0 0 320 280">
            <Defs>
              <RadialGradient id={glowId}>
                <Stop offset="0" stopColor="#CDB6F2" stopOpacity={0.55} />
                <Stop offset="1" stopColor="#CDB6F2" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Ellipse cx={160} cy={128} rx={155} ry={125} fill={`url(#${glowId})`} />
          </Svg>
        </LaunchMotionView>
        {cards.map((card) => (
          <LaunchMotionView
            key={card.kind}
            testID={`fabric-outfit-${card.kind}`}
            playback={playback}
            frames={card.frames}
            rasterize
            style={[s.card, { left: card.left, top: card.top, backgroundColor: card.bg }]}
          >
            <Text allowFontScaling={false} style={s.cardTitle}>
              {card.title}
            </Text>
            <Garment kind={card.kind} />
          </LaunchMotionView>
        ))}
        <LaunchMotionView playback={playback} frames={logoFrames} rasterize style={s.logo}>
          <Svg width={84} height={84} viewBox="0 0 100 100">
            <Rect width={100} height={100} rx={29} fill={brandColors.accent} />
            <Path d={madeTogetherPath} fill={brandColors.bg} />
            <Path d={madeTogetherFold} fill="#FFCAAF" />
          </Svg>
        </LaunchMotionView>
        <LaunchMotionView
          testID="fabric-panel"
          playback={playback}
          frames={fabricFrames}
          rasterize
          style={StyleSheet.absoluteFill}
        >
          <Svg width={320} height={280} viewBox="0 0 320 280">
            <Defs>
              <LinearGradient id={peachId} x1="0%" y1="0%" x2="60%" y2="100%">
                <Stop offset="0" stopColor="#FFCAAF" />
                <Stop offset="0.5" stopColor="#F3B89C" />
                <Stop offset="1" stopColor="#E6A687" />
              </LinearGradient>
            </Defs>
            <G transform="translate(118 98) scale(0.84)">
              <Path testID="fabric-panel-path" d={openFabric} fill={`url(#${peachId})`} />
            </G>
            <Path
              d="M22 182C107 206 191 158 298 177M26 187C111 211 194 163 295 182"
              fill="none"
              stroke="#FFF0E4"
              strokeWidth={1}
              strokeDasharray="3 4"
              opacity={0.8}
            />
            <Path
              d="M151 185C133 205 144 218 119 235M161 184C171 210 156 221 180 232"
              fill="none"
              stroke="#D18E73"
              strokeWidth={1.1}
              opacity={0.5}
            />
          </Svg>
        </LaunchMotionView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  logo: { position: 'absolute', left: 118, top: 98, width: 84, height: 84 },
  card: {
    position: 'absolute',
    width: 108,
    height: 164,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    paddingTop: 11,
    gap: 7,
    shadowColor: '#352447',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.09,
    shadowRadius: 14,
    // Keep the cards behind the fabric on Android as well as iOS.
    elevation: 0,
  },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 10, lineHeight: 14, color: '#51405F' },
});
