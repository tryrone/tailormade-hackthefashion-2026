import { scrubGoogleContent } from '../../../packages/core/src/placePersistence';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
// Account-scoped drafts. Native values are split below SecureStore's per-item warning size.
export type AccountDraftScope = Readonly<{ userId: string; epoch: number }>;
type AccountDraftState = {
  epoch: number;
  active: boolean;
  scope: AccountDraftScope;
  cleanup: Promise<void>;
  cleanupFailed: boolean;
};
const accounts = new Map<string, AccountDraftState>();
let registryChain: Promise<void> = Promise.resolve();
const chains = new Map<
  string,
  { pending: Promise<void>; scope: AccountDraftScope; chunks: number }
>();
const keyFor = (key: string) => `tailormade.draft.${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
function current(scope: AccountDraftScope | null, key?: string): scope is AccountDraftScope {
  if (!scope || (key !== undefined && !key.startsWith(scope.userId + '.'))) return false;
  const account = accounts.get(scope.userId);
  return Boolean(account?.active && account.scope === scope && account.epoch === scope.epoch);
}
function assertCurrent(
  scope: AccountDraftScope | null,
  key: string,
): asserts scope is AccountDraftScope {
  if (!current(scope, key)) throw new Error('Your account changed. Open this draft again.');
}
async function get(key: string) {
  return Platform.OS === 'web' ? sessionStorage.getItem(key) : SecureStore.getItemAsync(key);
}
async function put(key: string, value: string) {
  if (Platform.OS === 'web') sessionStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}
async function remove(key: string) {
  if (Platform.OS === 'web') sessionStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
async function readValue(key: string): Promise<string | null> {
  const count = Number(await get(`${key}.count`));
  if (!Number.isInteger(count) || count < 1 || count > 100) return null;
  const chunks = await Promise.all(Array.from({ length: count }, (_, i) => get(`${key}.${i}`)));
  return chunks.some((v) => v === null) ? null : chunks.join('');
}

// Stage a complete inactive manifest, then switch one small SecureStore pointer atomically.
// The last committed manifest remains readable if the app stops during any chunk write.
async function readRegistry(): Promise<string[]> {
  const slot = await get('tailormade.registry.active');
  if (slot !== null && slot !== 'a' && slot !== 'b')
    throw new Error('Private draft registry is unavailable.');
  const value = await readValue(slot ? `tailormade.registry.${slot}` : 'tailormade.registry');
  if (slot && value === null) throw new Error('Private draft registry is incomplete.');
  const index: unknown = JSON.parse(value ?? '[]');
  if (!Array.isArray(index) || !index.every((key) => typeof key === 'string'))
    throw new Error('Private draft registry is unavailable.');
  return index;
}
async function storedCount(key: string) {
  const raw = await get(key);
  if (raw === null) return 0;
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 0 || count > 100)
    throw new Error('Private draft storage is incomplete.');
  return count;
}
async function removeManifest(prefix: string) {
  const count = Math.max(
    await storedCount(`${prefix}.count`),
    await storedCount(`${prefix}.pendingCount`),
  );
  for (let i = 0; i < count; i++) await remove(`${prefix}.${i}`);
  await remove(`${prefix}.count`);
  await remove(`${prefix}.pendingCount`);
}
async function writeRegistry(index: string[]) {
  const active = await get('tailormade.registry.active');
  const slot = active === 'a' ? 'b' : 'a';
  const target = `tailormade.registry.${slot}`;
  const text = JSON.stringify(index),
    count = Math.ceil(text.length / 450);
  if (count > 100) throw new Error('Too many private drafts are saved on this device.');
  const previous = Math.max(
    await storedCount(`${target}.count`),
    await storedCount(`${target}.pendingCount`),
  );
  await put(`${target}.pendingCount`, String(Math.max(previous, count)));
  // Remove only the inactive commit marker. The active slot is never overwritten in place.
  await remove(`${target}.count`);
  for (let i = 0; i < count; i++) await put(`${target}.${i}`, text.slice(i * 450, (i + 1) * 450));
  for (let i = count; i < previous; i++) await remove(`${target}.${i}`);
  await put(`${target}.count`, String(count));
  await put('tailormade.registry.active', slot);
  await remove(`${target}.pendingCount`);
  // Old identifiers may be erased only after the new manifest is committed.
  if (active === 'a' || active === 'b') await removeManifest(`tailormade.registry.${active}`);
  await removeManifest('tailormade.registry');
}
function updateRegistry(update: (keys: string[]) => string[]) {
  registryChain = registryChain
    .catch(() => {})
    .then(async () => writeRegistry(update(await readRegistry())));
  return registryChain;
}

/** Called only after an authenticated, owned workspace succeeds. Normal refresh retains its token. */
export async function activateAccountDrafts(
  userId: string,
  stillCurrent: () => boolean,
): Promise<AccountDraftScope> {
  // A failed cleanup remains fail-closed. A later verified refresh can retry that cleanup.
  for (const [id, state] of accounts)
    if (state.cleanupFailed) void clearAccountDrafts(id).catch(() => {});
  let state = accounts.get(userId);
  if (!state) {
    state = {
      epoch: 0,
      active: false,
      scope: Object.freeze({ userId, epoch: 0 }),
      cleanup: Promise.resolve(),
      cleanupFailed: false,
    };
    accounts.set(userId, state);
  }
  const expected = state;
  await Promise.all([...accounts.values()].map((account) => account.cleanup));
  if (!stillCurrent() || accounts.get(userId) !== expected)
    throw new Error('Your account changed. Open this draft again.');
  expected.active = true;
  // Erase legacy provider content on account activation, including drafts not opened today.
  const prefix = keyFor(userId + '.');
  const keys =
    Platform.OS === 'web'
      ? Object.keys(sessionStorage)
          .filter((key) => key.startsWith(prefix) && key.endsWith('.count'))
          .map((key) => key.slice(0, -6))
      : (await readRegistry()).filter((key) => key.startsWith(prefix));
  for (const key of keys) {
    if (!stillCurrent()) throw new Error('Your account changed. Open this draft again.');
    await readDraft(key.slice('tailormade.draft.'.length), expected.scope);
  }
  return expected.scope;
}

export async function readDraft<T>(
  key: string,
  scope: AccountDraftScope | null,
): Promise<T | null> {
  if (!current(scope, key)) return null;
  try {
    const target = keyFor(key);
    await chains.get(target)?.pending;
    if (!current(scope, key)) return null;
    const value = await readValue(target);
    if (!current(scope, key) || !value) return null;
    const clean = scrubGoogleContent(JSON.parse(value));
    if (JSON.stringify(clean) !== value) await writeDraft(key, clean, scope);
    return current(scope, key) ? (clean as T) : null;
  } catch {
    return null;
  }
}
export function writeDraft(
  key: string,
  value: unknown,
  scope: AccountDraftScope | null,
): Promise<void> {
  if (!current(scope, key))
    return Promise.reject(new Error('Your account changed. Open this draft again.'));
  const target = keyFor(key);
  const entry = { pending: Promise.resolve(), scope, chunks: chains.get(target)?.chunks ?? 0 };
  const pending = (chains.get(target)?.pending ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      assertCurrent(scope, key);
      const previous = await storedCount(`${target}.count`);
      const text = value === null ? '' : JSON.stringify(scrubGoogleContent(value)),
        count = Math.ceil(text.length / 450);
      if (count > 100) throw new Error('This private draft is too large to save on the device.');
      entry.chunks = Math.max(
        entry.chunks,
        previous,
        await storedCount(`${target}.pendingCount`),
        count,
      );
      // Both discoverability and the erasure bound commit before the first private byte changes.
      if (Platform.OS !== 'web') await updateRegistry((keys) => [...new Set([...keys, target])]);
      await put(`${target}.pendingCount`, String(entry.chunks));
      await remove(`${target}.count`);
      for (let i = 0; i < count; i++)
        await put(`${target}.${i}`, text.slice(i * 450, (i + 1) * 450));
      for (let i = count; i < entry.chunks; i++) await remove(`${target}.${i}`);
      if (count) await put(`${target}.count`, String(count));
      await remove(`${target}.pendingCount`);
      if (Platform.OS !== 'web' && !count)
        await updateRegistry((keys) => keys.filter((key) => key !== target));
      // Clearing drains this write before erasure. Never report a stale persistence as success.
      assertCurrent(scope, key);
    });
  entry.pending = pending;
  chains.set(target, entry);
  return pending;
}

const flushers = new Set<{ flush: () => Promise<void>; scope: AccountDraftScope | null }>();
export function registerDraftFlusher(flush: () => Promise<void>, scope: AccountDraftScope | null) {
  const entry = { flush, scope };
  flushers.add(entry);
  return () => {
    flushers.delete(entry);
  };
}
export async function flushDrafts() {
  await Promise.all(
    [...flushers].map(async ({ flush, scope }) => {
      if (!current(scope)) return;
      try {
        await flush();
      } catch (error) {
        if (current(scope)) throw error;
      }
    }),
  );
  await Promise.all(
    [...chains.values()].filter(({ scope }) => current(scope)).map(({ pending }) => pending),
  );
}

/** Bind callbacks once per render. Old async callbacks keep their old token, never the new login's. */
export function draftAccess(scope: AccountDraftScope | null) {
  return {
    readDraft: <T>(key: string) => readDraft<T>(key, scope),
    writeDraft: (key: string, value: unknown) => writeDraft(key, value, scope),
    registerDraftFlusher: (flush: () => Promise<void>) => registerDraftFlusher(flush, scope),
  };
}

export function clearAccountDrafts(userId: string): Promise<void> {
  const previous = accounts.get(userId);
  const epoch = (previous?.epoch ?? 0) + 1;
  const state: AccountDraftState = {
    epoch,
    active: false,
    scope: Object.freeze({ userId, epoch }),
    cleanup: Promise.resolve(),
    cleanupFailed: false,
  };
  // Invalidation is synchronous, including already-registered callbacks and queued writes.
  accounts.set(userId, state);
  const pending = [...chains.values()]
    .filter(({ scope }) => scope.userId === userId)
    .map(({ pending }) => pending);
  state.cleanup = (async () => {
    await previous?.cleanup.catch(() => {});
    await Promise.allSettled(pending);
    await registryChain.catch(() => {});
    const prefix = keyFor(userId + '.');
    if (Platform.OS === 'web') {
      for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) await remove(key);
    } else {
      // Include tracked writes even if they failed before registering their first chunk.
      const registered = await readRegistry();
      const targets = [...new Set([...registered, ...chains.keys()])].filter((v) =>
        v.startsWith(prefix),
      );
      for (const target of targets) {
        const count = Math.max(
          await storedCount(`${target}.count`),
          await storedCount(`${target}.pendingCount`),
          chains.get(target)?.chunks ?? 0,
        );
        for (let i = 0; i < count; i++) await remove(`${target}.${i}`);
        await remove(`${target}.count`);
        await remove(`${target}.pendingCount`);
      }
      await updateRegistry((keys) => keys.filter((target) => !target.startsWith(prefix)));
    }
    for (const key of chains.keys()) if (key.startsWith(prefix)) chains.delete(key);
  })().catch((error) => {
    state.cleanupFailed = true;
    throw error;
  });
  return state.cleanup;
}
