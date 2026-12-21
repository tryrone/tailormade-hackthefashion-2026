import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../../state';
import { Brand, Button, Heading, Page, Txt } from '../../ui';
export default function Preview() {
  const { preview } = useApp();
  const { next } = useLocalSearchParams<{ next?: string }>();
  function open(role: 'customer' | 'tailor') {
    preview(role);
    router.replace(next === 'notifications' ? '/notifications' : '/');
  }
  return (
    <Page>
      <Brand />
      <Heading>Development previews</Heading>
      <Txt>Fictional, read-only workspaces for local testing.</Txt>
      <Button
        title="Test generated dress"
        onPress={() => router.push('/garment-trial?dress=true')}
      />
      <Button title="Test generated garment" onPress={() => router.push('/garment-trial')} />
      <Button title="Explore customer preview" onPress={() => open('customer')} />
      <Button title="Explore tailor preview" onPress={() => open('tailor')} />
    </Page>
  );
}
