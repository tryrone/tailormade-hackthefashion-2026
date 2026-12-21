import React from 'react';
import { Linking } from 'react-native';
import { Page, Heading, Txt, BackButton } from '../src/ui';
import { TextLink } from '../src/ProfileUI';
import { router } from 'expo-router';

/** Public, account-free disclosure used by both native and hosted staging address search. */
export default function Legal() {
  return (
    <Page editorial>
      <BackButton
        label="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <Heading>Address search privacy and terms</Heading>
      <Txt>
        TailorMade uses Google Maps Platform to help you find a nearby place for delivery or pickup.
        Searching sends your search text and a random search-session token to Google through our
        authenticated server. We do not request your device’s GPS location.
      </Txt>
      <Txt>
        Google place names, suggested addresses and coordinates are displayed temporarily. We save
        only the place ID when you select a Google result; no extra address form is required.
        Manually entered addresses and any account contact details used for delivery are stored
        separately. Google details are fetched again when you open a location preview. A Google
        match does not establish delivery coverage or the exact entrance.
      </Txt>
      <Txt>
        Your delivery details are private to you and authorised operations staff. Assigned makers
        receive only the information required for their work. Changes to saved addresses do not
        change existing orders. Account deletion is available in Account; unresolved orders and
        legal obligations may require retention of independently entered order details.
      </Txt>
      <Txt>
        By using address search you agree to the Google Maps and Google Maps Platform terms. Google
        processes search data under its Privacy Policy. Manual address entry is available if you
        prefer not to search.
      </Txt>
      <TextLink
        title="Google Maps terms of service"
        onPress={() => void Linking.openURL('https://maps.google.com/help/terms_maps/')}
      />
      <TextLink
        title="Google Maps Platform terms"
        onPress={() => void Linking.openURL('https://cloud.google.com/maps-platform/terms')}
      />
      <TextLink
        title="Google Privacy Policy"
        onPress={() => void Linking.openURL('https://policies.google.com/privacy')}
      />
    </Page>
  );
}
