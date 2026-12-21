import React from 'react';
import { Platform } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { brandColors, madeTogetherPath, madeTogetherFold } from '@tailormade/core';

/** Shared Made Together artwork; the parent supplies its accessible brand label. */
export function BrandMark({ size = 30, tile = true }: { size?: number; tile?: boolean }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden
      {...(Platform.OS === 'web' ? {} : { accessible: false })}
    >
      {tile && <Rect width={100} height={100} rx={29} fill={brandColors.accent} />}
      <Path d={madeTogetherPath} fill={tile ? brandColors.bg : brandColors.ink} />
      <Path d={madeTogetherFold} fill="#FFCAAF" />
    </Svg>
  );
}
