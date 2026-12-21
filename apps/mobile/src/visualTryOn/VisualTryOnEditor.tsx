import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Button, Heading, Notice, Txt } from '../ui';
import { VisualScene } from './VisualScene';
import { defaultPlacement, type PhotoPlacement } from './model';
import type { VisualCommand } from './html';
import { preparePhoto } from './preparePhoto';
import { emptyPhotoEdits, type PreparedPhoto } from './photo';
import { PhotoEditor } from './PhotoEditor';
import { allowVisualDrafts, visualDrafts } from './draftStorage';
import { useApp } from '../state';

import { engineeringAvatar, avatarKey, type VisualAvatar } from './body';
export function VisualTryOnEditor({
  avatar = engineeringAvatar,
  initialAsset,
  lockedReference = false,
}: {
  avatar?: VisualAvatar;
  initialAsset?: ImagePicker.ImagePickerAsset;
  lockedReference?: boolean;
}) {
  const identity = avatarKey(avatar);
  const referenceHash = useRef('');
  const [preparing, setPreparing] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null),
    [placement, setPlacement] = useState(defaultPlacement),
    [revision, setRevision] = useState(2);
  const [rotation, setRotation] = useState(0),
    [zoom, setZoom] = useState(1),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [problem, setProblem] = useState('');
  const selection = useRef(0);
  const { session } = useApp();
  const owner = session?.user.id ?? 'development';
  const [edits, setEdits] = useState(emptyPhotoEdits),
    [notice, setNotice] = useState('');
  const [editorSession, setEditorSession] = useState(0);
  useEffect(() => {
    allowVisualDrafts(owner);
    selection.current++;
    setPhoto(null);
    setEdits(emptyPhotoEdits);
    setPlacement(defaultPlacement);
    setFailed(false);
    setUnsupported(false);
    setProblem('');
    setNotice('');
    setPreparing(false);
    setRevision((r) => r + 1);
    return () => {
      selection.current++;
    };
  }, [owner, identity]);
  const edit = useMemo<VisualCommand>(
    () => ({
      type: 'visual-edit',
      value: { revision, photo: photo?.data ?? null, placement, edits },
    }),
    [revision, photo, placement, edits],
  );
  const camera = useMemo<VisualCommand>(
    () => ({ type: 'visual-camera', rotation, zoom }),
    [rotation, zoom],
  );
  useEffect(() => {
    if (!initialAsset) return;
    const token = ++selection.current;
    setPreparing(true);
    setProblem('');
    referenceHash.current = '';
    void preparePhoto(initialAsset)
      .then((normalized) => {
        if (token !== selection.current) return;
        referenceHash.current = normalized.metadata.sourceHash;
        setPhoto(normalized);
        setEdits(emptyPhotoEdits);
        setPlacement(defaultPlacement);
        setRevision((r) => r + 1);
        setPreparing(false);
      })
      .catch(() => {
        if (token === selection.current) {
          setPreparing(false);
          setProblem(
            'This reference could not be prepared locally. Your original photo and request remain unchanged.',
          );
        }
      });
    return () => {
      if (selection.current === token) selection.current++;
    };
  }, [initialAsset, identity]);
  function adjust(key: keyof PhotoPlacement, amount: number) {
    setPlacement((p) => ({
      ...p,
      [key]: Math.max(
        key === 'scale' ? 0.25 : key === 'rotation' ? -Math.PI : -1,
        Math.min(key === 'scale' ? 3 : key === 'rotation' ? Math.PI : 1, p[key] + amount),
      ),
    }));
    setRevision((r) => r + 1);
  }
  async function choose() {
    const token = ++selection.current;
    setProblem('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        base64: false,
        exif: false,
      });
      if (result.canceled || token !== selection.current) return;
      const normalized = await preparePhoto(result.assets[0]);
      if (token !== selection.current) return;
      setPhoto(normalized);
      setEditorSession((n) => n + 1);
      setEdits(emptyPhotoEdits);
      setNotice('');
      setPlacement(defaultPlacement);
      setRevision((r) => r + 1);
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : 'Photo could not be normalized. Try a smaller JPEG or PNG.',
      );
    }
  }
  return (
    <View style={{ gap: 16 }}>
      <Heading>
        {avatar.source === 'engineering' ? 'Photo styling trial' : 'Local styling preview'}
      </Heading>
      <Txt>
        {avatar.source === 'engineering'
          ? 'Development trial on a fixed synthetic avatar. This is not your saved body or an accurate fit prediction.'
          : avatar.source === 'order-snapshot'
            ? 'Uses this order’s frozen measurements with the current avatar renderer and an approximately adapted A-line template. It does not replace any historical preview or predict fit.'
            : 'Uses your saved measurements on the existing body model with an approximately adapted A-line template. This is a styling illustration, not an accurate fit prediction.'}
      </Txt>
      <Txt>
        One A-line template. Shape and placement are approximate; sides and back use a plain colour.
        Crop and outline the garment to keep background and skin out of the texture.
      </Txt>
      {lockedReference ? (
        <Txt>
          Your original order reference stays unchanged. Editing here changes only the local styling
          preview.
        </Txt>
      ) : (
        <Button title={photo ? 'Replace dress photo' : 'Choose dress photo'} onPress={choose} />
      )}
      {preparing ? <Notice>Preparing your reference locally…</Notice> : null}
      {problem ? <Notice>{problem}</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}
      {failed || unsupported ? (
        <>
          <Notice>
            {unsupported
              ? 'This template could not adapt to the saved body within its visual limits. Your original reference and order remain unchanged.'
              : 'The local viewer could not render. Your photo has not been uploaded.'}
          </Notice>
          {!unsupported ? (
            <Button
              title="Retry viewer"
              onPress={() => {
                setFailed(false);
                setRetry((r) => r + 1);
              }}
            />
          ) : null}
        </>
      ) : (
        <View style={{ height: 460, borderRadius: 16, overflow: 'hidden' }}>
          <VisualScene
            key={`${identity}-${retry}`}
            avatar={avatar}
            edit={edit}
            camera={camera}
            onError={() => setFailed(true)}
            onUnsupported={() => setUnsupported(true)}
          />
        </View>
      )}
      <View style={{ gap: 8 }}>
        <Button title="Rotate 90°" onPress={() => setRotation((r) => r + Math.PI / 2)} secondary />
        <Button title="Zoom in" onPress={() => setZoom((z) => Math.min(1.5, z + 0.15))} secondary />
        <Button
          title="Zoom out"
          onPress={() => setZoom((z) => Math.max(0.8, z - 0.15))}
          secondary
        />
        <Button
          title="Reset view"
          onPress={() => {
            setZoom(1);
            setRotation(0);
          }}
          secondary
        />
      </View>
      {photo ? (
        <PhotoEditor
          key={`${photo.metadata.normalizedHash}-${editorSession}`}
          photo={photo}
          value={edits}
          onChange={(value) => {
            setEdits(value);
            setRevision((r) => r + 1);
          }}
        />
      ) : null}
      <Button
        title="Save local styling draft"
        disabled={!photo || unsupported}
        secondary
        onPress={async () => {
          if (!photo) return;
          const token = selection.current;
          try {
            await visualDrafts.save(owner, photo, edits, placement, avatar);
            if (token === selection.current) setNotice('Saved privately on this device.');
          } catch {
            if (token === selection.current)
              setProblem('Local draft could not be saved. Your current edits remain available.');
          }
        }}
      />
      <Button
        title="Reopen local styling draft"
        disabled={preparing || (lockedReference && !photo)}
        secondary
        onPress={async () => {
          const token = ++selection.current;
          try {
            const saved = await visualDrafts.load(owner, avatar);
            if (token !== selection.current) return;
            if (!saved) {
              setNotice('No saved local styling draft.');
              return;
            }
            if (lockedReference && saved.photo.metadata.sourceHash !== referenceHash.current)
              throw new Error(
                'This saved styling uses another reference. Your selected order photo has not been replaced.',
              );
            setPhoto(saved.photo);
            setEditorSession((n) => n + 1);
            setEdits(saved.edits);
            setPlacement(saved.placement);
            setRevision((r) => r + 1);
            setNotice('Local styling draft reopened.');
          } catch (error) {
            if (token === selection.current)
              setProblem(
                error instanceof Error
                  ? error.message
                  : 'Saved draft is unavailable. Your current reference is unchanged.',
              );
          }
        }}
      />
      <Button
        title="Delete local styling draft"
        secondary
        onPress={async () => {
          try {
            await visualDrafts.remove(owner);
            setNotice('Saved local photo draft deleted.');
          } catch {
            setProblem('Draft deletion failed. Try again before signing out.');
          }
        }}
      />
      <Txt>Photo placement — use these buttons or drag the avatar to inspect the result.</Txt>
      <View style={{ gap: 8 }}>
        {(
          [
            ['Photo left', 'x', -0.05],
            ['Photo right', 'x', 0.05],
            ['Photo up', 'y', -0.05],
            ['Photo down', 'y', 0.05],
            ['Photo larger', 'scale', 0.1],
            ['Photo smaller', 'scale', -0.1],
            ['Turn photo left', 'rotation', -0.1],
            ['Turn photo right', 'rotation', 0.1],
          ] as const
        ).map(([title, key, amount]) => (
          <Button
            key={title}
            title={title}
            onPress={() => adjust(key, amount)}
            secondary
            disabled={!photo}
          />
        ))}
        <Button
          title="Reset photo placement"
          secondary
          onPress={() => {
            setPlacement(defaultPlacement);
            setRevision((r) => r + 1);
          }}
        />
        <Button
          disabled={lockedReference}
          title="Remove photo"
          secondary
          onPress={() => {
            selection.current++;
            setPhoto(null);
            setEdits(emptyPhotoEdits);
            setPlacement(defaultPlacement);
            setRevision((r) => r + 1);
          }}
        />
      </View>
      <Txt>
        No photo, measurement or model is sent to a service. Edits are temporary unless you save a
        local draft. Saved source photos and edits stay in private app storage; use Delete to remove
        them. Signing out removes the account’s local styling draft.
      </Txt>
    </View>
  );
}
