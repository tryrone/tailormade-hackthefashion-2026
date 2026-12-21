import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Notice, Txt } from '../ui';
import { PhotoEditor } from '../visualTryOn/PhotoEditor';
import { emptyPhotoEdits, type PreparedPhoto } from '../visualTryOn/photo';
import { defaultPlacement } from '../visualTryOn/model';
import {
  emptyPanelPhoto,
  panelPhotoProblem,
  photoPanels,
  type PhotoPanel,
  type PanelLayout,
  type PanelAssignment,
} from '../visualTryOn/panelPhoto';
import { familyIdentityKey, type FamilyBundle } from '../visualTryOn/referenceFamily';
import { panelEdits } from '../visualTryOn/panelDraftStorage';
import { ReferenceSleevePreview } from './ReferenceSleevePreview';
export function ReferencePanelEditor({
  bundle,
  owner,
  photo,
}: {
  bundle: FamilyBundle;
  owner: string;
  photo: PreparedPhoto;
}) {
  const asset = bundle.top,
    assetHash = asset.assetHash,
    layout = asset.panelLayout as PanelLayout;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [storageBusy, setStorageBusy] = useState(false),
    [editorEpoch, setEditorEpoch] = useState(0);
  const [mapping, setMapping] = useState(() => emptyPanelPhoto(photo.metadata, assetHash)),
    [selected, setSelected] = useState<PhotoPanel>('torso'),
    [notice, setNotice] = useState('');
  const [drafts, setDrafts] = useState<Record<PhotoPanel, PanelAssignment>>(() => {
    const empty = (): PanelAssignment => ({
      edits: { crop: { ...emptyPhotoEdits.crop }, polygon: [] },
      placement: { ...defaultPlacement },
    });
    return { torso: empty(), viewer_left_sleeve: empty(), viewer_right_sleeve: empty() };
  });
  if (!layout) return <Notice>No reviewed UV layout is available for this candidate.</Notice>;
  const draft = drafts[selected];
  async function storage(action: 'save' | 'load' | 'delete') {
    setStorageBusy(true);
    setNotice('');
    try {
      if (action === 'save') {
        await panelEdits.save(owner, bundle, photo.metadata, mapping);
        if (alive.current)
          setNotice(
            'Saved panel edits only. Reopening requires the same photo, body, asset and pair.',
          );
      }
      if (action === 'load') {
        const saved = await panelEdits.load(owner, bundle, photo.metadata);
        if (alive.current) {
          if (saved) {
            setMapping(saved);
            setEditorEpoch((n) => n + 1);
            const restored = (p: PhotoPanel): PanelAssignment =>
              saved.panels[p] ?? {
                edits: { crop: { ...emptyPhotoEdits.crop }, polygon: [] },
                placement: { ...defaultPlacement },
              };
            setDrafts({
              torso: restored('torso'),
              viewer_left_sleeve: restored('viewer_left_sleeve'),
              viewer_right_sleeve: restored('viewer_right_sleeve'),
            });
            setNotice(
              'Reopened matching panel edits. The selected photo and body were not replaced.',
            );
          } else setNotice('No saved panel edits for this account.');
        }
      }
      if (action === 'delete') {
        await panelEdits.remove(owner);
        if (alive.current) setNotice('Saved panel edits deleted.');
      }
    } catch (e) {
      if (alive.current) setNotice(e instanceof Error ? e.message : 'Local panel storage failed.');
    } finally {
      if (alive.current) setStorageBusy(false);
    }
  }
  function apply() {
    const next = { ...mapping, panels: { ...mapping.panels, [selected]: draft } },
      problem = panelPhotoProblem(next, photo.metadata, layout!);
    if (problem) {
      setNotice(problem);
      return;
    }
    setMapping(next);
    setNotice(
      'Applied this manually masked region. Other panels keep their own assignments or stay plain.',
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <Txt>
        Manual front-panel photo placement. Assign only visible fabric; leave sleeves plain when
        hidden. Backs, caps and side walls stay plain. These geometry candidates remain disabled.
      </Txt>
      <Txt>
        Synthetic body: {bundle.identity.bodyId}.{' '}
        {bundle.bottom ? 'Includes the exact qualified neutral trouser pair.' : 'Top only.'} No
        customer body or order is changed.
      </Txt>
      {photoPanels.map((panel) => (
        <Button
          key={panel}
          secondary
          title={`${selected === panel ? '✓ ' : ''}${panel.replaceAll('_', ' ')} · ${mapping.panels[panel] ? 'assigned' : 'plain / unobserved'}`}
          onPress={() => {
            setSelected(panel);
            setNotice('');
          }}
        />
      ))}
      <Txt>
        {selected === 'torso'
          ? 'Align the torso upright.'
          : selected === 'viewer_right_sleeve'
            ? 'For this sleeve strip, align shoulder to the left and cuff to the right.'
            : 'For this sleeve strip, align cuff to the left and shoulder to the right.'}{' '}
        Crop and outline this region; use rotation to align it. No region is detected or mirrored
        automatically.
      </Txt>
      <PhotoEditor
        key={`${photo.metadata.sourceHash}-${assetHash}-${selected}-${editorEpoch}`}
        photo={photo}
        value={draft.edits}
        onChange={(edits) => setDrafts((d) => ({ ...d, [selected]: { ...d[selected], edits } }))}
      />
      <Button
        title="Rotate source region 15°"
        secondary
        onPress={() =>
          setDrafts((d) => ({
            ...d,
            [selected]: {
              ...d[selected],
              placement: {
                ...d[selected].placement,
                rotation:
                  d[selected].placement.rotation + Math.PI / 12 > Math.PI
                    ? -Math.PI
                    : d[selected].placement.rotation + Math.PI / 12,
              },
            },
          }))
        }
      />
      <Button title="Apply masked photo to this panel" onPress={apply} />
      <Button
        title="Leave this panel plain"
        secondary
        onPress={() => {
          setMapping((m) => ({ ...m, panels: { ...m.panels, [selected]: null } }));
          setNotice('This panel is plain; no hidden fabric was inferred.');
        }}
      />
      {notice ? <Notice>{notice}</Notice> : null}
      <Button
        title="Save local panel edits"
        disabled={storageBusy}
        secondary
        onPress={() => void storage('save')}
      />
      <Button
        title="Reopen matching panel edits"
        disabled={storageBusy}
        secondary
        onPress={() => void storage('load')}
      />
      <Button
        title="Delete saved panel edits"
        disabled={storageBusy}
        secondary
        onPress={() => void storage('delete')}
      />
      <Txt>
        One metadata-only saved slot per account. Reselect the same image and engineering
        combination to reopen it; image bytes and body geometry are not saved here.
      </Txt>
      <ReferenceSleevePreview
        key={familyIdentityKey(bundle.identity)}
        bundle={bundle}
        photo={photo}
        mapping={mapping}
      />
    </View>
  );
}
