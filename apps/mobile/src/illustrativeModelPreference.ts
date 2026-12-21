import {
  approximateModelShapesFor,
  type ApproximateModelForm,
  type ApproximateModelShape,
} from '@tailormade/core';

/** A display choice only. Never a body profile, measurement, or processing consent. */
export type IllustrativeModelSelection = {
  form: ApproximateModelForm;
  shape: ApproximateModelShape;
};
export const defaultIllustrativeModel: IllustrativeModelSelection = {
  form: 'feminine',
  shape: 'standard',
};
export type IllustrativeModelScope = 'loading' | 'guest' | 'demo' | `account:${string}`;
type Snapshot = {
  scope: IllustrativeModelScope;
  ready: boolean;
  selection: IllustrativeModelSelection;
  storageError: boolean;
};
type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};
export function validIllustrativeModelSelection(
  value: unknown,
): value is IllustrativeModelSelection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const choice = value as Record<string, unknown>;
  return (
    Object.keys(choice).sort().join(',') === 'form,shape' &&
    (choice.form === 'feminine' || choice.form === 'masculine') &&
    approximateModelShapesFor(choice.form).includes(choice.shape as ApproximateModelShape)
  );
}
function parsePreference(raw: string | null): IllustrativeModelSelection | null {
  try {
    const parsed = JSON.parse(raw ?? 'null');
    if (!parsed || parsed.version !== 1) return null;
    const { version: _version, ...selection } = parsed;
    return validIllustrativeModelSelection(selection) ? selection : null;
  } catch {
    return null;
  }
}
export function illustrativeModelPreferenceKey(accountId: string) {
  // Lossless encoding avoids SecureStore's restricted characters and account-key collisions.
  return `tailormade.illustrative-model.v1.${Array.from(accountId, (c) => c.codePointAt(0)!.toString(16)).join('_')}`;
}

/** Serialized persistence and generation checks keep late reads/writes in their own account. */
export function createIllustrativeModelPreferenceStore(storage: Storage) {
  let snapshot: Snapshot = {
    scope: 'loading',
    ready: false,
    selection: { ...defaultIllustrativeModel },
    storageError: false,
  };
  let generation = 0;
  let guestChoice: IllustrativeModelSelection | null = null;
  const listeners = new Set<() => void>();
  const writes = new Map<string, Promise<void>>();
  function publish(next: Snapshot) {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }
  function persist(
    scope: `account:${string}`,
    selection: IllustrativeModelSelection,
    epoch: number,
  ) {
    const key = illustrativeModelPreferenceKey(scope.slice('account:'.length));
    const write = (writes.get(key) ?? Promise.resolve())
      .catch(() => {})
      .then(() => storage.setItem(key, JSON.stringify({ version: 1, ...selection })))
      .then(() => {
        if (epoch === generation && snapshot.scope === scope)
          publish({ ...snapshot, storageError: false });
      })
      .catch(() => {
        if (epoch === generation && snapshot.scope === scope)
          publish({ ...snapshot, storageError: true });
      });
    writes.set(key, write);
    return write;
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async activate(scope: IllustrativeModelScope) {
      if (scope === snapshot.scope) return;
      const epoch = ++generation;
      const account = scope.startsWith('account:') ? (scope as `account:${string}`) : null;
      // An explicit anonymous choice may be adopted once. Accounts and demo never seed it.
      const pending = snapshot.scope === 'guest' && account ? guestChoice : null;
      guestChoice = null;
      publish({
        scope,
        ready: scope !== 'loading' && !account,
        selection: { ...defaultIllustrativeModel },
        storageError: false,
      });
      if (!account) return;
      const key = illustrativeModelPreferenceKey(account.slice('account:'.length));
      let saved: IllustrativeModelSelection | null = null;
      let storageError = false;
      try {
        await writes.get(key);
        saved = parsePreference(await storage.getItem(key));
      } catch {
        storageError = true;
      }
      if (epoch !== generation || snapshot.scope !== scope) return;
      const selection = saved ?? pending ?? { ...defaultIllustrativeModel };
      publish({ scope, ready: true, selection, storageError });
      // A failed read must not overwrite a possibly valid existing account preference.
      if (!saved && pending && !storageError) await persist(account, selection, epoch);
    },
    async setSelection(selection: IllustrativeModelSelection) {
      if (!snapshot.ready || !validIllustrativeModelSelection(selection)) return;
      const next = { form: selection.form, shape: selection.shape };
      const scope = snapshot.scope;
      publish({ ...snapshot, selection: next });
      if (scope === 'guest') guestChoice = next;
      if (scope.startsWith('account:'))
        await persist(scope as `account:${string}`, next, generation);
    },
  };
}
