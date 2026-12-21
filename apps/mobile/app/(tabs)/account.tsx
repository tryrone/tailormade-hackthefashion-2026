import { CompactIdentity, SectionHeading, Shortcut } from '../../src/DesignSystem';
import { MotionPressable } from '../../src/MotionFeedback';
import { StylistArt } from '../../src/StylistArt';
import { fonts } from '../../src/typography';
import { Icon } from '../../src/Icon';
import { MakerProfile } from '../../src/MakerScreens';
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Gate } from '../../src/Gate';
import { useApp } from '../../src/state';
import { Button, PageTitle, Page, PreviewNote, Txt, light as c } from '../../src/ui';
import { MenuGroup, MenuRow, TextLink } from '../../src/ProfileUI';
import { SignOutRow } from '../../src/SignOutRow';
export default function Account() {
  const { data, demo, session, switchRole } = useApp();
  const open = (section: string) => router.push(`/profile/${section}`);
  if (data?.role === 'tailor')
    return (
      <Gate>
        <MakerProfile />
      </Gate>
    );
  return (
    <Gate>
      <Page editorial>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <PageTitle>My space</PageTitle>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="View updates"
            onPress={() => router.push('/notifications')}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: c.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="notification" size={18} color={c.ink} />
          </MotionPressable>
        </View>
        {!demo && data?.profile.maker_status === 'approved' && (
          <Button
            secondary
            title="Switch to tailor workroom"
            onPress={() => {
              switchRole();
              router.replace('/');
            }}
          />
        )}
        <CompactIdentity
          name={data?.profile.name || 'Your account'}
          email={session?.user.email || (demo ? 'alex@example.test' : undefined)}
          badge="Customer"
          onEdit={() => open('details')}
        />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Shortcut
            title="Saved looks"
            detail="Your inspiration, together"
            icon="heart"
            onPress={() => router.push('/discover?saved=true')}
          />
          <Shortcut
            title="Style searches"
            detail="Requests & curated finds"
            icon="search"
            tone="peach"
            onPress={() => router.push('/sourcing')}
          />
        </View>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Review my measurements"
          onPress={() => router.push('/measurements')}
          style={{
            marginTop: 18,
            backgroundColor: c.mint,
            borderRadius: 26,
            overflow: 'hidden',
            padding: 20,
            minHeight: 168,
            justifyContent: 'center',
          }}
        >
          <View
            pointerEvents="none"
            style={{ position: 'absolute', right: -20, bottom: -8, width: '42%', height: '92%' }}
          >
            <StylistArt pose="fit" decorative />
          </View>
          <View style={{ width: '72%', gap: 9 }}>
            <Txt
              variant="caption"
              style={{ fontSize: 9, lineHeight: 14, fontWeight: '700', letterSpacing: 1 }}
            >
              YOUR FIT PASSPORT
            </Txt>
            <Txt
              variant="section"
              style={{ fontFamily: fonts.brand, fontSize: 22, lineHeight: 28 }}
            >
              Made around you.
            </Txt>
            <Txt variant="caption" muted>
              {data?.measurement
                ? `Confirmed ${new Date(data.measurement.confirmed_at).toLocaleDateString()}`
                : 'Ready for your first measurements.'}
            </Txt>
            <Txt variant="caption" style={{ fontWeight: '700', color: c.success }}>
              Open My fit →
            </Txt>
          </View>
        </MotionPressable>
        <SectionHeading title="Your account" />
        <MenuGroup>
          <MenuRow
            title="Personal details"
            description="Name, email and contact"
            icon="account"
            onPress={() => open('details')}
          />
          <MenuRow
            title="Delivery addresses"
            description="Your saved destinations"
            icon="pin"
            onPress={() => open('addresses')}
          />
          <MenuRow
            title="Picture guide & previews"
            description="Models and saved style studies"
            icon="eye"
            onPress={() => router.push('/style-previews')}
          />
        </MenuGroup>
        <SectionHeading title="Preferences & support" />
        <MenuGroup>
          <MenuRow
            title="Notifications & reminders"
            description="Choose your updates"
            icon="notification"
            onPress={() => open('notifications')}
          />
          <MenuRow
            title="Privacy & my data"
            description="Your information and choices"
            icon="shield"
            onPress={() => open('privacy')}
          />
          <MenuRow
            title="Help · Show a guide again"
            description="A hand when you need it"
            icon="help"
            onPress={() => router.push('/help')}
          />
          <MenuRow title="Contact support" icon="message" onPress={() => router.push('/support')} />
          <MenuRow
            title="Fit & cancellation policies"
            icon="help"
            onPress={() => open('policies')}
          />
          <MenuRow
            title={
              data?.profile.maker_status === 'approved' ? 'Your maker account' : 'Become a maker'
            }
            description="Bring your craft to the studio"
            icon="maker"
            onPress={() => open('maker')}
          />
        </MenuGroup>
        <TextLink title="Replay introduction" onPress={() => router.push('/onboarding')} />
        <SignOutRow />
        {demo && <PreviewNote role={data?.role || 'customer'} />}
      </Page>
    </Gate>
  );
}
