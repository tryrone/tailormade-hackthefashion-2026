/** Client recovery only: the server remains the source of request and upload truth. */
export const customerRequestSteps = ['Photo', 'Needed details', 'Check and send'] as const;

export function createRequestActionLock() {
  let running = false;
  return {
    async run(work: () => Promise<unknown>) {
      if (running) return;
      running = true;
      try {
        await work();
      } finally {
        running = false;
      }
    },
  };
}

/** Never upload until the exact recovery IDs have been saved locally. */
export async function finishCustomerReference(steps: {
  persist: () => Promise<unknown>;
  upload: () => Promise<unknown>;
  finalize: () => Promise<unknown>;
  refresh: () => Promise<unknown>;
}) {
  await steps.persist();
  await steps.upload();
  await steps.finalize();
  await steps.refresh();
}

/** Invalidates old async work, including switching away and back to the same account. */
export function createRequestScopeGuard(initialOwner: string) {
  let owner = initialOwner;
  let generation = 0;
  return {
    update(nextOwner: string) {
      if (nextOwner !== owner) {
        owner = nextOwner;
        generation++;
      }
    },
    invalidate() {
      generation++;
    },
    capture() {
      const captured = generation;
      return {
        isCurrent: () => captured === generation,
        assertCurrent() {
          if (captured !== generation)
            throw new Error('The account changed. Open your request again.');
        },
      };
    },
  };
}

/** Authoritative response for the new private draft protocol, never inferred from an upload. */
export type CustomerRequestState = {
  id: string;
  state: 'draft' | 'finalized' | 'abandoned';
  reference_id: string | null;
  reference_path: string | null;
};

export function requestState(value: unknown, expectedId?: string): CustomerRequestState {
  const result = value as Partial<CustomerRequestState> | null;
  if (
    !result ||
    typeof result.id !== 'string' ||
    (expectedId && result.id !== expectedId) ||
    !['draft', 'finalized', 'abandoned'].includes(result.state ?? '') ||
    (result.state === 'finalized' && (!result.reference_id || !result.reference_path))
  )
    throw new Error('We could not confirm this request. Try again with the same request.');
  return result as CustomerRequestState;
}

export function assertOriginalRequestReference(
  submission: Record<string, unknown>,
  hash: string,
  contentType: string,
) {
  if (submission.reference_sha256 !== hash || submission.reference_content_type !== contentType)
    throw new Error('Choose the same original photo to finish this saved request.');
}
