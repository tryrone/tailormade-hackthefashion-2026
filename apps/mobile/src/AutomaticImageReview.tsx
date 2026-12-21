import { ReadyImage } from './ReadyImage';
import React, { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import {
  automaticImageReviewDetails,
  automaticImageReviewKey,
  automaticImageReviewSummary,
  observeAutomaticImageDetail,
  type AutomaticImageReviewContext,
  type AutomaticImageReview as Review,
  type AutomaticImageObservation,
} from '@tailormade/core';
import { Button, Notice, Txt, usePalette } from './ui';
import { loadedPhotoRatio, PhotoViewer } from './PhotoViewer';

type Props = {
  context: AutomaticImageReviewContext;
  reference: string | null;
  avatar: string | null;
  blocked: boolean;
  onImageError: () => void;
};
const options: { value: AutomaticImageObservation; label: string }[] = [
  { value: 'checked', label: 'Checked' },
  { value: 'changed', label: 'Changed' },
  { value: 'unknown', label: "Can't judge" },
];

/** A new pairing, recovery, link, or error remounts the local review synchronously. */
export function AutomaticImageReview(props: Props) {
  return <ImageReview key={JSON.stringify([props.context, props.blocked])} {...props} />;
}

function ImageReview({ context, reference, avatar, blocked, onImageError }: Props) {
  const c = usePalette();
  const [review, setReview] = useState<Review | null>(null);
  const [loaded, setLoaded] = useState({ reference: false, avatar: false, result: false });
  const [failed, setFailed] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [resultRatio, setResultRatio] = useState(1);
  const key = automaticImageReviewKey(context);
  const referenceMatches =
    !!reference &&
    typeof context.referenceHash === 'string' &&
    /^[a-f0-9]{64}$/.test(context.referenceHash) &&
    context.localReferenceHash === context.referenceHash;
  const avatarMatches =
    !!avatar &&
    typeof context.avatarHash === 'string' &&
    /^[a-f0-9]{64}$/.test(context.avatarHash) &&
    context.localAvatarHash === context.avatarHash;
  const canReview = !!key && !blocked && !failed && Object.values(loaded).every(Boolean);
  const summary = automaticImageReviewSummary(review, key, canReview);
  const imageFailed = () => {
    setFailed(true);
    setReview(null);
  };

  return (
    <View
      style={{
        gap: 16,
        padding: 18,
        borderRadius: 24,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.line,
      }}
    >
      <Txt style={{ fontWeight: '700' }}>Compare reference and result</Txt>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1, gap: 6 }}>
          <Txt>Garment reference</Txt>
          {referenceMatches ? (
            <Image
              accessible
              accessibilityLabel="Matching original garment reference for this result"
              source={{ uri: reference! }}
              onLoad={() => setLoaded((value) => ({ ...value, reference: true }))}
              onError={imageFailed}
              style={{
                height: 220,
                width: '100%',
                resizeMode: 'contain',
                borderRadius: 18,
                backgroundColor: c.soft,
              }}
            />
          ) : (
            <Txt>Original reference unavailable. Review incomplete.</Txt>
          )}
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Txt>Submitted avatar</Txt>
          {avatarMatches ? (
            <Image
              accessible
              accessibilityLabel="Matching submitted avatar for body pose and proportion comparison"
              source={{ uri: avatar! }}
              onLoad={() => setLoaded((value) => ({ ...value, avatar: true }))}
              onError={imageFailed}
              style={{
                height: 220,
                width: '100%',
                resizeMode: 'contain',
                borderRadius: 18,
                backgroundColor: c.soft,
              }}
            />
          ) : (
            <Txt>Submitted avatar unavailable. Review incomplete.</Txt>
          )}
        </View>
      </View>
      <Txt>Generated illustration</Txt>
      <ReadyImage
        ready={context.status === 'ready'}
        identity={JSON.stringify([context.jobId, context.resultUrl, context.revision])}
        accessible
        accessibilityLabel="AI-generated illustrative outfit image, not a 3D or fitted garment"
        source={{ uri: context.resultUrl! }}
        onLoad={(event) => {
          const ratio = loadedPhotoRatio(event);
          if (ratio) setResultRatio(ratio);
          setLoaded((value) => ({ ...value, result: true }));
        }}
        onError={() => {
          imageFailed();
          onImageError();
        }}
        style={{
          width: '100%',
          aspectRatio: Math.max(0.65, Math.min(2, resultRatio)),
          resizeMode: 'contain',
          backgroundColor: c.soft,
          borderRadius: 14,
        }}
      />
      {loaded.result && (
        <Button
          secondary
          icon="expandPhoto"
          title="View full preview"
          onPress={() => setViewing(true)}
        />
      )}
      {viewing && (
        <PhotoViewer
          uri={context.resultUrl ?? undefined}
          title="Outfit preview"
          label="Full outfit preview"
          onClose={() => setViewing(false)}
        />
      )}
      <View accessible accessibilityLiveRegion="polite" accessibilityLabel={summary.label}>
        <Txt style={{ fontWeight: '700' }}>{summary.label}</Txt>
      </View>
      <Txt>
        Check each visible detail against the original images. Checked records only your visual
        comparison, not design accuracy, matched measurements or fit. Hidden or unclear details stay
        unknown.
      </Txt>
      {!canReview ? (
        <Notice>
          Review is incomplete until the matching original reference, submitted avatar and result
          are all available and visible. Refresh this request if an image failed to load.
        </Notice>
      ) : null}
      {automaticImageReviewDetails.map(({ key: detail, label }) => (
        <View key={detail} style={{ gap: 6 }}>
          <Txt>{label}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {options.map(({ value, label: option }) => {
              const selected =
                canReview && review?.key === key && review.observations[detail] === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityLabel={`${label}: ${option}`}
                  accessibilityState={{ checked: !!selected, disabled: !canReview }}
                  disabled={!canReview}
                  onPress={() =>
                    setReview((previous) =>
                      observeAutomaticImageDetail(previous, key, detail, value),
                    )
                  }
                  style={{
                    minHeight: 44,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: selected ? c.ink : c.line,
                    backgroundColor: selected ? c.soft : c.surface,
                    opacity: canReview ? 1 : 0.5,
                  }}
                >
                  <Txt>{option}</Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {summary.remaining ? <Txt>{summary.remaining} details not reviewed or unclear.</Txt> : null}
      {summary.changed.length ? (
        <Notice>
          Changes flagged:{' '}
          {automaticImageReviewDetails
            .filter(({ key: detail }) => summary.changed.includes(detail))
            .map(({ label }) => label)
            .join(', ')}
          . This result may not represent the intended outfit or body. No new image is requested by
          this review.
        </Notice>
      ) : null}
      <Button
        secondary
        title="Reset visual review"
        disabled={!review}
        onPress={() => setReview(null)}
      />
      <Txt>
        This review stays on this screen and resets when you recover or refresh the request.
      </Txt>
    </View>
  );
}
