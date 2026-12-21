import React from 'react';
import { Image } from 'react-native';
const artwork = {
  stylist: require('../assets/expressive/stylist.png'),
  fit: require('../assets/expressive/fit.png'),
  maker: require('../assets/expressive/maker.png'),
};
/** Brand illustration only. Never a body scan, product photo or generated try-on result. */
export function StylistArt({
  pose = 'stylist',
  decorative = false,
}: {
  pose?: keyof typeof artwork;
  decorative?: boolean;
}) {
  return (
    <Image
      testID={`expressive-art-${pose}`}
      source={artwork[pose]}
      resizeMode="contain"
      style={{ width: '100%', height: '100%' }}
      accessible={!decorative}
      accessibilityLabel={
        decorative
          ? undefined
          : pose === 'maker'
            ? 'Expressive cartoon tailor at a sewing machine'
            : pose === 'fit'
              ? 'Expressive cartoon stylist checking a dress; illustration only'
              : 'Expressive cartoon stylist presenting a purple jacket'
      }
    />
  );
}
