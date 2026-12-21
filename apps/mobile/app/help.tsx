import React from 'react';
import { View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useApp } from '../src/state';
import { BackButton, Button, Page, PageTitle, Txt } from '../src/ui';
import { ArtBanner, ScreenHeading, TaskSection } from '../src/DesignSystem';
import { MenuGroup, MenuRow } from '../src/ProfileUI';
import { TaskGuide } from '../src/TaskGuide';
import { guideIdsForRole, isTaskGuideId, taskGuides } from '../src/taskGuides';
export default function Help() {
  const { data } = useApp();
  const { guide: requested } = useLocalSearchParams<{ guide?: string }>();
  const role = data?.role === 'tailor' ? 'tailor' : 'customer';
  const chosen = isTaskGuideId(requested) && taskGuides[requested].role === role ? requested : null;
  const ids = guideIdsForRole(role).sort((a, b) => Number(b === chosen) - Number(a === chosen));
  return (
    <Page>
      <Stack.Screen options={{ headerShown: false }} />
      <BackButton
        showLabel
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <ScreenHeading
        title="A hand, whenever you need it"
        subtitle="Find the right place to start."
        eyebrow="Help & support"
      />
      <ArtBanner title="Good people. Here to help." detail="Keep your outfit reference handy." />
      <TaskSection title="Let’s sort it out">
        <MenuRow
          title="Help with an outfit"
          description="Quote, production or delivery"
          icon="orders"
          onPress={() => router.push('/orders')}
        />
        <MenuRow
          title="Talk to the studio"
          description="Account and general questions"
          icon="message"
          onPress={() => router.push(role === 'tailor' ? '/maker/support' : '/support')}
        />
      </TaskSection>
      <TaskSection title="Good to know">
        <MenuRow
          title="Fit & order policy"
          icon="fit"
          onPress={() => router.push('/profile/policies')}
        />
        <MenuRow
          title="Privacy policy"
          icon="shield"
          onPress={() => router.push('/profile/policy')}
        />
      </TaskSection>
      <Txt variant="section">Quick guides</Txt>
      {data && (
        <Button secondary title="Replay guided tour" onPress={() => router.push('/?tour=1')} />
      )}
      {ids.map((id) => (
        <TaskGuide key={id} guide={id} initiallyOpen={chosen === id} />
      ))}
      <View style={{ marginTop: 12, gap: 8 }}>
        <Txt accessibilityRole="header" variant="section">
          Need more help?
        </Txt>
        <Txt muted variant="supporting">
          Studio is the team that checks work and prices. Use the help form to ask a question.
        </Txt>
        <Button
          secondary
          title={role === 'tailor' ? 'Contact Studio' : 'Contact support'}
          onPress={() => router.push(role === 'tailor' ? '/maker/support' : '/support')}
        />
      </View>
    </Page>
  );
}
