import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  View,
  type DimensionValue,
} from 'react-native';
import { PhotoViewer } from './PhotoViewer';
import Svg, { Path } from 'react-native-svg';
import { router, type Href } from 'expo-router';
import type { Garment } from '@tailormade/core';
import { BackButton, Txt, light as c } from './ui';
import { Sheet } from './Sheet';
import { Icon, type IconName } from './Icon';

export function OutfitHeader({
  title,
  fallback = '/',
  backLabel = 'Back',
  action,
  onBack,
}: {
  title: string;
  fallback?: Href;
  backLabel?: string;
  action?: React.ReactNode;
  onBack?: () => void;
}) {
  return (
    <View style={{ gap: 12, marginBottom: 20 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <BackButton
          showLabel
          label={backLabel}
          onPress={
            onBack ?? (() => (router.canGoBack() ? router.back() : router.replace(fallback)))
          }
        />
        {action}
      </View>
      {Boolean(title) && (
        <Txt
          accessibilityRole="header"
          variant="title"
          style={{ fontFamily: 'Manrope_800ExtraBold', letterSpacing: -1 }}
        >
          {title}
        </Txt>
      )}
    </View>
  );
}
export function FlowProgress({ step, labels }: { step: number; labels: readonly string[] }) {
  return (
    <View
      style={{ gap: 10, marginBottom: 12 }}
      accessibilityLabel={`Step ${step + 1} of ${labels.length}: ${labels[step]}`}
    >
      <Txt variant="supporting" muted>
        Step {step + 1} of {labels.length} · {labels[step]}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 6 }} aria-hidden>
        {labels.map((label, i) => (
          <View
            key={label}
            style={{
              height: 3,
              borderRadius: 2,
              flex: 1,
              backgroundColor: i <= step ? c.accent : c.line,
            }}
          />
        ))}
      </View>
    </View>
  );
}
export function CheckRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingVertical: 10,
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderWidth: 1.5,
          borderColor: checked ? c.ink : c.muted,
          borderRadius: 5,
          backgroundColor: checked ? c.ink : c.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Txt variant="body" style={{ color: c.bg }}>
          {checked ? '✓' : ''}
        </Txt>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="body">{label}</Txt>
        {Boolean(description) && (
          <Txt variant="supporting" muted>
            {description}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}
export function OutfitRow({
  title,
  description,
  onPress,
  icon = 'next',
  label,
}: {
  title: string;
  description?: string;
  onPress: () => void;
  icon?: IconName;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 68,
        paddingVertical: 14,
        paddingHorizontal: 16,
        backgroundColor: c.surface,
        borderRadius: 20,
        marginVertical: 6,
        borderWidth: 1,
        borderColor: c.line,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <View style={{ flex: 1, gap: 5 }}>
        <Txt variant="body" style={{ fontWeight: '600' }}>
          {title}
        </Txt>
        {Boolean(description) && (
          <Txt variant="supporting" muted>
            {description}
          </Txt>
        )}
      </View>
      <Icon name={icon} color={c.muted} size={18} />
    </Pressable>
  );
}
export function OutfitSection({
  title,
  edit,
  onEdit,
  children,
}: {
  title: string;
  edit?: string;
  onEdit?: () => void;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        gap: 16,
        padding: 18,
        borderWidth: 1,
        borderColor: c.line,
        borderRadius: 24,
        backgroundColor: c.surface,
        marginVertical: 8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Txt variant="section" style={{ fontWeight: '600', flex: 1 }}>
          {title}
        </Txt>
        {onEdit && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={edit ?? `Edit ${title.toLowerCase()}`}
            onPress={onEdit}
            style={{ minHeight: 48, minWidth: 48, justifyContent: 'center' }}
          >
            <Txt variant="supporting" style={{ color: c.accent, fontWeight: '600' }}>
              Edit
            </Txt>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}
const paths: Record<Garment, string> = {
  shirt:
    'M20 8 12 12 3 24 12 30 17 23 17 52 47 52 47 23 52 30 61 24 52 12 44 8 40 16 24 16Z M24 16 32 22 40 16 M32 22V52',
  trousers: 'M16 8H48L51 54H35L32 27 29 54H13Z M16 15H48 M32 8V27',
  matching_set:
    'M15 8 10 11 3 20 10 24 14 19 14 34H38V19L42 24 49 20 42 11 37 8 33 14H19Z M21 38H48L51 58H38L35 47 32 58H19Z',
  dress: 'M22 6H28L32 12 36 6H42L40 23 53 56H11L24 23Z M24 23H40',
};
export function GarmentTiles({
  value,
  options,
  onChange,
}: {
  value: Garment;
  options: Garment[];
  onChange: (g: Garment) => void;
}) {
  return (
    <View style={{ gap: 12, marginVertical: 8 }}>
      <Txt variant="section" style={{ fontWeight: '600' }}>
        What should we make?
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {options.map((g) => {
          const selected = value === g;
          return (
            <Pressable
              key={g}
              accessibilityRole="radio"
              accessibilityLabel={`What should we make?: ${g.replaceAll('_', ' ')}`}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onChange(g)}
              style={({ pressed }) => ({
                width: '47%',
                flexGrow: 1,
                minHeight: 112,
                padding: 14,
                gap: 8,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: selected ? c.ink : c.line,
                backgroundColor: selected ? c.ink : c.surface,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Svg
                  width={40}
                  height={40}
                  viewBox="0 0 64 64"
                  {...(Platform.OS === 'web' ? { 'aria-hidden': true } : { accessible: false })}
                >
                  <Path
                    d={paths[g]}
                    stroke={selected ? c.bg : c.ink}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
                {selected && <Txt style={{ color: c.bg }}>✓</Txt>}
              </View>
              <Txt
                variant="body"
                style={{
                  color: selected ? c.bg : c.ink,
                  fontWeight: '600',
                  textTransform: 'capitalize',
                }}
              >
                {g.replaceAll('_', ' ')}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
export const fitDescriptions: Record<string, string> = {
  fitted: 'A closer silhouette',
  regular: 'A balanced everyday silhouette',
  relaxed: 'A looser silhouette',
  oversized: 'A silhouette with more volume',
};
export function FitChoice({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <OutfitRow
        title={`Fit · ${value.charAt(0).toUpperCase() + value.slice(1)}`}
        description={fitDescriptions[value]}
        label="Change outfit fit"
        onPress={() => setOpen(true)}
      />
      <Sheet open={open} title="Choose your fit" onClose={() => setOpen(false)}>
        <Txt muted variant="supporting">
          Choose a silhouette. Final garment allowances are agreed with your tailor.
        </Txt>
        {Object.entries(fitDescriptions).map(([fit, detail]) => (
          <Pressable
            key={fit}
            accessibilityRole="radio"
            accessibilityLabel={`Your fit for this outfit: ${fit}`}
            accessibilityState={{ checked: value === fit, selected: value === fit }}
            onPress={() => {
              onChange(fit);
              setOpen(false);
            }}
            style={{
              paddingVertical: 16,
              minHeight: 56,
              borderBottomWidth: 1,
              borderColor: c.line,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <View style={{ flex: 1, gap: 5 }}>
              <Txt style={{ textTransform: 'capitalize', fontWeight: '600' }}>{fit}</Txt>
              <Txt variant="supporting" muted>
                {detail}
              </Txt>
            </View>
            <Txt>{fit === value ? '●' : '○'}</Txt>
          </Pressable>
        ))}
      </Sheet>
    </>
  );
}
type ReferenceImageProps = {
  uri?: string;
  label?: string;
  viewerTitle?: string;
  width?: DimensionValue;
  height?: number;
  compact?: boolean;
  unavailable?: boolean;
  onRetry?: () => void;
};

export function ReferenceImage(props: ReferenceImageProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ReferenceImageContent key={props.uri} {...props} onOpen={() => setOpen(true)} />
      {open && (
        <PhotoViewer
          uri={props.uri}
          title={props.viewerTitle ?? 'Reference photo'}
          label={props.viewerTitle ? (props.label ?? props.viewerTitle) : 'Full outfit reference'}
          onClose={() => setOpen(false)}
          onRetry={props.onRetry}
        />
      )}
    </>
  );
}

function ReferenceImageContent({
  uri,
  label = 'Outfit reference',
  width = 88,
  height = 104,
  compact = false,
  unavailable = false,
  onRetry,
  onOpen,
}: ReferenceImageProps & { onOpen: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const error = unavailable || failed;
  const pending = !loaded && !error;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setFailed(true), 15000);
    return () => clearTimeout(timer);
  }, [attempt, pending]);
  const labelLower = label.toLowerCase();
  return (
    <>
      <Pressable
        accessibilityRole={pending ? 'progressbar' : 'button'}
        accessibilityLabel={
          pending ? `Loading ${labelLower}` : error ? `Retry ${labelLower}` : `View ${labelLower}`
        }
        accessibilityState={{ busy: pending }}
        onPress={
          pending
            ? undefined
            : () => {
                if (!error) {
                  onOpen();
                  return;
                }
                setFailed(false);
                setAttempt((value) => value + 1);
                onRetry?.();
              }
        }
        style={{ width, height, borderRadius: 20, overflow: 'hidden', backgroundColor: c.soft }}
      >
        {uri && (
          <Image
            key={attempt}
            source={{ uri, cache: 'default' }}
            testID="reference-photo-image"
            aria-hidden
            resizeMode="contain"
            onLoad={() => {
              setLoaded(true);
              setFailed(false);
            }}
            onError={() => {
              setFailed(true);
              setLoaded(false);
            }}
            style={{ width: '100%', height: '100%', opacity: loaded ? 1 : 0 }}
          />
        )}
        {!loaded && (
          <View
            pointerEvents="none"
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: 8,
            }}
          >
            {error ? (
              <Icon name="refresh" color={c.accent} size={24} />
            ) : (
              <ActivityIndicator color={c.accent} />
            )}
            {(!compact || error) && (
              <Txt variant="caption" muted style={{ textAlign: 'center' }}>
                {error ? 'Retry photo' : 'Loading photo…'}
              </Txt>
            )}
          </View>
        )}
        {loaded && (
          <View
            pointerEvents="none"
            testID="reference-photo-open"
            style={{
              position: 'absolute',
              right: compact ? 5 : 12,
              bottom: compact ? 5 : 12,
              borderRadius: 16,
              backgroundColor: c.surface,
              paddingHorizontal: compact ? 6 : 10,
              paddingVertical: 6,
            }}
          >
            {compact ? (
              <Icon name="expandPhoto" size={15} color={c.ink} />
            ) : (
              <Txt variant="caption">View full photo</Txt>
            )}
          </View>
        )}
      </Pressable>
    </>
  );
}
