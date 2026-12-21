import type { Workspace } from '@tailormade/core';

/** In-memory only. Never put this measurement-bearing value in URLs, storage or logs. */
export function automaticImageIdentity(
  data: Workspace | null,
  owner: string | undefined,
  demo: boolean,
  synthetic = false,
) {
  return JSON.stringify({
    owner,
    profile: data?.profile.id,
    demo,
    synthetic,
    measurement: data?.measurement,
    gender: data?.profile.gender,
    bodyForm: data?.profile.body_form,
    bodySnapshotVersion: 1,
  });
}
