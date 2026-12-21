import React, { useState } from 'react';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Button, Notice, Txt } from '../ui';
import { OutfitViewer } from '../OutfitViewer';
import { VisualTryOnEditor } from './VisualTryOnEditor';
import { validAvatar, type VisualAvatar } from './body';

// New local exposure only; never enables old remote preview or automatic-release flags.
export const localStylingEnabled = typeof __DEV__ !== 'undefined' && __DEV__;
export function LocalStylingEntry({
  avatar,
  problem,
  reference,
  order = false,
}: {
  avatar?: VisualAvatar;
  problem?: string;
  reference?: ImagePickerAsset;
  order?: boolean;
}) {
  const [opened, setOpened] = useState<{
      avatar: VisualAvatar;
      reference?: ImagePickerAsset;
    } | null>(null),
    [error, setError] = useState('');
  return (
    <>
      <Button
        secondary
        title={order ? 'Style a local photo on this order’s avatar' : 'Style this photo locally'}
        onPress={() => {
          if (problem || !validAvatar(avatar)) {
            setError(
              problem ||
                'A supported saved body is unavailable. Your original reference and order remain unchanged.',
            );
            return;
          }
          setError('');
          // Freeze this opening's inputs; later profile/reference changes cannot silently retarget it.
          setOpened({
            avatar: JSON.parse(JSON.stringify(avatar)),
            reference: reference ? { ...reference } : undefined,
          });
        }}
      />
      {error ? <Notice>{error}</Notice> : null}
      {opened ? (
        <OutfitViewer open onClose={() => setOpened(null)}>
          {order ? (
            <Txt>
              Choose a local copy to explore styling. This does not replace, approve or upload the
              saved order reference.
            </Txt>
          ) : null}
          <VisualTryOnEditor
            avatar={opened.avatar}
            initialAsset={opened.reference}
            lockedReference={Boolean(opened.reference)}
          />
        </OutfitViewer>
      ) : null}
    </>
  );
}
