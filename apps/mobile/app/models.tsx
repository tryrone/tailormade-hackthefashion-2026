import React from 'react';
import { Stack, router } from 'expo-router';
import { View } from 'react-native';
import { BackButton, Button, Page, PageTitle, Txt, light as c } from '../src/ui';
import { ScreenHeading, TaskSection } from '../src/DesignSystem';
import { IllustrativeModelChoices } from '../src/IllustrativeModelChoices';
export default function Models() {
  return (
    <Page>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <BackButton
            showLabel
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            secondary
            title="Help"
            icon="help"
            onPress={() => router.push('/help?guide=customer-preview')}
          />
        </View>
      </View>
      <ScreenHeading
        title="A starting point for possibilities"
        eyebrow="Picture guide"
        subtitle="Choose a model for visual studies. Your measurements stay separate."
      />
      <TaskSection title="Your picture guide">
        <IllustrativeModelChoices />
      </TaskSection>
      <Txt variant="supporting" muted>
        Choosing a model does not make a picture, share a photo or approve a price.
      </Txt>
      <Button
        title="Done"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
    </Page>
  );
}
