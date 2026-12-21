/** Local human observations only. These never certify garment fidelity, measurements or fit. */
export const automaticImageReviewDetails = [
  { key: 'length', label: 'Hem / garment length' },
  { key: 'silhouette', label: 'Overall silhouette' },
  { key: 'neckline', label: 'Neckline / collar' },
  { key: 'sleeves', label: 'Sleeves' },
  { key: 'colourPattern', label: 'Colour / pattern' },
  { key: 'pieces', label: 'All outfit pieces' },
  { key: 'construction', label: 'Visible seams / construction' },
  { key: 'body', label: 'Body pose / proportions' },
] as const;

export type AutomaticImageReviewDetail = (typeof automaticImageReviewDetails)[number]['key'];
export type AutomaticImageObservation = 'checked' | 'changed' | 'unknown';
export type AutomaticImageReview = {
  key: string;
  observations: Partial<Record<AutomaticImageReviewDetail, AutomaticImageObservation>>;
};
export type AutomaticImageReviewContext = {
  jobId: string;
  status: string;
  resultUrl: string | null | undefined;
  referenceHash: string | null | undefined;
  avatarHash: string | null | undefined;
  localReferenceHash: string | null | undefined;
  localAvatarHash: string | null | undefined;
  bodyIdentity: string;
  /** Changed on explicit recovery/refresh, or when a screen error invalidates the review. */
  revision: number;
};

/** Missing or mismatched source identity must never become a reviewable result. */
export function automaticImageReviewKey(context: AutomaticImageReviewContext): string | null {
  const hash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  if (
    context.status !== 'ready' ||
    typeof context.jobId !== 'string' ||
    !context.jobId.trim() ||
    typeof context.bodyIdentity !== 'string' ||
    !context.bodyIdentity.trim() ||
    typeof context.resultUrl !== 'string' ||
    !context.resultUrl.trim() ||
    !Number.isSafeInteger(context.revision) ||
    context.revision < 0 ||
    !hash(context.referenceHash) ||
    !hash(context.avatarHash) ||
    context.localReferenceHash !== context.referenceHash ||
    context.localAvatarHash !== context.avatarHash
  )
    return null;
  return JSON.stringify([
    context.jobId,
    context.bodyIdentity,
    context.referenceHash,
    context.avatarHash,
    context.resultUrl,
    context.revision,
  ]);
}

export function observeAutomaticImageDetail(
  review: AutomaticImageReview | null,
  key: string | null,
  detail: AutomaticImageReviewDetail,
  observation: AutomaticImageObservation,
): AutomaticImageReview | null {
  if (!key) return null;
  return {
    key,
    observations: {
      ...(review?.key === key ? review.observations : {}),
      [detail]: observation,
    },
  };
}

export function automaticImageReviewSummary(
  review: AutomaticImageReview | null,
  key: string | null,
  imagesVisible: boolean,
) {
  const observations = key && imagesVisible && review?.key === key ? review.observations : {};
  const changed = automaticImageReviewDetails
    .filter(({ key: detail }) => observations[detail] === 'changed')
    .map(({ key: detail }) => detail);
  const remaining = automaticImageReviewDetails.filter(
    ({ key: detail }) => !['checked', 'changed'].includes(observations[detail] ?? 'unknown'),
  ).length;
  const status = changed.length
    ? 'changes-noticed'
    : remaining === 0
      ? 'visually-checked'
      : 'not-reviewed';
  return {
    status,
    label:
      status === 'changes-noticed'
        ? 'Changes noticed'
        : status === 'visually-checked'
          ? 'Visually checked, not fit verified'
          : 'Not reviewed',
    changed,
    remaining,
  } as const;
}
