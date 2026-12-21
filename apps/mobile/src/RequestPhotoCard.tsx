import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { ImagePlus, Check, SlidersHorizontal, ChevronRight } from 'lucide-react-native';
import { brandColors as c } from '@tailormade/core';
import { ReferenceImage } from './OutfitUI';
import { TextLink } from './ProfileUI';
import { Txt } from './ui';

/** Presentation only: the parent retains original-photo handling, locks and draft recovery. */
export function RequestPhotoCard({
  uri,
  busy,
  onChoose,
  onRemove,
}: {
  uri?: string;
  busy: boolean;
  onChoose: () => void;
  onRemove: () => void;
}) {
  const { width } = useWindowDimensions();
  if (uri)
    return (
      <View
        style={{
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 28,
          backgroundColor: c.surface,
          padding: 20,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Check size={18} strokeWidth={1.5} color={c.success} aria-hidden />
          <Txt variant="supporting" style={{ fontWeight: '600' }}>
            Photo added
          </Txt>
        </View>
        <View style={{ alignItems: 'center' }}>
          <ReferenceImage
            uri={uri}
            label="Selected outfit reference"
            width={Math.min(260, width - 84)}
            height={220}
          />
        </View>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <TextLink
            title="Change reference image"
            onPress={() => {
              if (!busy) onChoose();
            }}
          />
          <TextLink
            title="Remove reference photo"
            onPress={() => {
              if (!busy) onRemove();
            }}
          />
        </View>
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add a reference photo"
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={onChoose}
      style={({ pressed }) => ({
        minHeight: 240,
        padding: 26,
        borderRadius: 28,
        borderWidth: 1,
        borderColor: '#DDD0F4',
        backgroundColor: c.soft,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        opacity: busy ? 0.6 : pressed ? 0.85 : 1,
      })}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 22,
          backgroundColor: c.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ImagePlus size={30} strokeWidth={1.5} color={c.accent} aria-hidden />
      </View>
      <Txt variant="section" style={{ fontWeight: '600', textAlign: 'center' }}>
        Choose a photo
      </Txt>
      <Txt variant="supporting" muted style={{ textAlign: 'center', maxWidth: 260 }}>
        A screenshot or saved outfit you’d love to wear.
      </Txt>
    </Pressable>
  );
}
export function RequestPhotoNotes({ detail, onPress }: { detail: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? 'Your details' : 'Add details (optional)'}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 76,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderColor: c.line,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <SlidersHorizontal size={20} strokeWidth={1.5} color={c.muted} aria-hidden />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="supporting" style={{ fontWeight: '600' }}>
          {detail ? 'Your details' : 'Add details (optional)'}
        </Txt>
        <Txt variant="supporting" muted>
          {detail
            ? detail.length > 160
              ? detail.slice(0, 157) + '…'
              : detail
            : 'Notes, colour or fabric preferences'}
        </Txt>
      </View>
      <ChevronRight size={18} strokeWidth={1.5} color={c.muted} aria-hidden />
    </Pressable>
  );
}
