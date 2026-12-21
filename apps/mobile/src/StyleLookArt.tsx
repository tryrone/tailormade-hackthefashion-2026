import React from 'react';
import Svg, { Path, Ellipse, Circle, G } from 'react-native-svg';
import { brandColors as c } from '@tailormade/core';
/** Native vector companions: confident outlines, cel shadows, actual garment details. */
export function StyleLookArt({
  kind = 'dress',
  color = c.accent,
}: {
  kind?: string;
  color?: string;
}) {
  const trousers = kind === 'trousers',
    shirt = kind === 'shirt' || kind === 'matching_set';
  return (
    <Svg
      viewBox="0 0 260 300"
      width="100%"
      height="100%"
      accessibilityLabel={`Illustrated ${kind}; not a product photograph`}
    >
      <Ellipse cx={130} cy={277} rx={78} ry={8} fill={c.ink} opacity={0.08} />
      <G stroke={c.ink} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round">
        <Path
          d="M129 34c-14-11 5-26 11-14 4 9-10 14-10 25L69 66q-6 6 1 8h120q7-2 1-8l-61-21"
          fill="none"
          stroke="#C88E55"
        />
        {trousers ? (
          <>
            <Path d="M79 68h103l-7 90 23 106-49 3-18-103-18 103-50-3 23-106Z" fill="#FB937C" />
            <Path d="m139 88-8 76 18 103 18-1-20-118 6-60" fill="#C65A76" stroke="none" />
            <Path
              d="M81 83h99M130 84v39m-42-30q8 22-9 26m91-26q-8 22 9 26M92 150l-16 101m85-101 22 101"
              fill="none"
            />
            <Circle cx={140} cy={76} r={3} fill={c.lime} />
          </>
        ) : kind === 'accessory' ? (
          <>
            <Path d="M94 117V86c0-51 72-51 72 0v31" fill="none" strokeWidth={12} />
            <Path d="m70 108 120 0 17 134q-76 31-154 0Z" fill={color} />
            <Path d="m172 109 18 0 17 133-27 7-8-140" fill="#50247F" stroke="none" />
            <Path d="M78 150q52 24 104 0M128 156v24" fill="none" />
            <Circle cx={129} cy={180} r={7} fill={c.lime} />
          </>
        ) : shirt ? (
          <>
            <Path
              d="m100 62-49 24-17 54 36 15 17-31-4 128q47 11 95 0l-4-128 17 31 36-15-17-54-49-24-30 15Z"
              fill={color}
            />
            <Path d="m153 84 21 40 4 128-25 4Z" fill="#50247F" stroke="none" />
            <Path
              d="m100 62 31 15-20 27-18-32m68-10-30 15 20 27 18-32M131 92v155M150 119h23v27h-23"
              fill="none"
            />
            {[119, 151, 183, 215].map((y) => (
              <Circle key={y} cx={137} cy={y} r={2.5} fill={c.lime} stroke="none" />
            ))}
            <Path d="m43 133 29 12m117 0 30-12" fill="none" />
          </>
        ) : (
          <>
            <Path
              d="m103 62-25 10-26 45 26 18 18-29 8 39-45 111q70 22 142 0l-45-111 8-39 18 29 26-18-26-45-25-10q-25 33-54 0Z"
              fill={color}
            />
            <Path d="m142 89 14 56 45 111-29 7-39-114Z" fill="#50247F" stroke="none" />
            <Path
              d="M105 145h50M112 170l-25 76m45-81-1 88m20-83 25 76M102 84l28 34 28-34"
              fill="none"
            />
            <Path d="M103 139h53v12h-53Z" fill={c.lime} />
            <Circle cx={130} cy={145} r={4} fill="#F9D99C" />
          </>
        )}
      </G>
    </Svg>
  );
}
