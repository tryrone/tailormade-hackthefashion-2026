import { ScreenHeading, TaskSection } from './DesignSystem';
import React, { useState } from 'react';
import { IllustrativeModelChoices } from './IllustrativeModelChoices';
import { useApp } from './state';
import { Page, Heading, Txt, Choices, Button, Notice, useAction } from './ui';
export function ProfileSetup() {
  const { data, command } = useApp();
  const [gender, setGender] = useState('');
  const action = useAction();
  return (
    <Page>
      <ScreenHeading
        title="Make room for you"
        subtitle="A few details for your personal studio."
        eyebrow="Getting to know you"
      />
      <Txt>
        Your tailor uses this information when reviewing your fit. We’ll automatically show the
        matching measurement guide.
      </Txt>
      <Choices label="Gender" value={gender} options={['male', 'female']} onChange={setGender} />
      <Txt variant="caption" muted>
        You can change this later in Personal details.
      </Txt>
      <Txt variant="label">Your visual preview model</Txt>
      <IllustrativeModelChoices />
      {!!action.message && <Notice error={action.failed}>{action.message}</Notice>}
      <Button
        title="Continue"
        disabled={!gender}
        onPress={() =>
          action.run(
            () =>
              command('profile', {
                name: data!.profile.name,
                reminders: data!.profile.reminders,
                gender,
                body_form: gender === 'female' ? 'feminine' : 'masculine',
              }),
            'Profile ready.',
            'Setting up your profile…',
          )
        }
      />
    </Page>
  );
}
