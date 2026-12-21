import React from 'react';
import { router } from 'expo-router';
import { Image, Linking, View } from 'react-native';
import { TextLink } from './ProfileUI';
import { Txt } from './ui';
import type { PlaceLocation } from '../../../packages/core/src/placeLocation';

export function GoogleAttribution({
  attributions = [],
}: {
  attributions?: PlaceLocation['attributions'];
}) {
  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <Image
          source={require('../assets/google-maps-attribution.png')}
          accessibilityLabel="Google Maps"
          style={{ width: 98, height: 18 }}
          resizeMode="contain"
        />
        <TextLink title="Privacy & terms" onPress={() => router.push('/legal')} />
      </View>
      {attributions.map((item, index) =>
        item.provider_uri ? (
          <TextLink
            key={index}
            title={item.provider}
            onPress={() => void Linking.openURL(item.provider_uri!)}
          />
        ) : (
          <Txt key={index} variant="caption">
            {item.provider}
          </Txt>
        ),
      )}
    </View>
  );
}
