/** Retired procedural clothing is never presented as a reference-driven preview. */
export const previewEnabled = false;
/** Enable only after migration 016; server readiness is a separate gate. */
export const referencePreviewEnabled = process.env.EXPO_PUBLIC_REFERENCE_PREVIEW_ENABLED === 'true';

/** Enable only after migration 018 and dress readiness review. */
export const dressRequestsEnabled = process.env.EXPO_PUBLIC_DRESS_REQUESTS_ENABLED === 'true';
