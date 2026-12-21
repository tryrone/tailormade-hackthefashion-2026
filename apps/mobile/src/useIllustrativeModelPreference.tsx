import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useApp } from './state';
import {
  createIllustrativeModelPreferenceStore,
  defaultIllustrativeModel,
  type IllustrativeModelScope,
  type IllustrativeModelSelection,
} from './illustrativeModelPreference';

type Preference = {
  ready: boolean;
  selection: IllustrativeModelSelection;
  setSelection: (selection: IllustrativeModelSelection) => Promise<void>;
  accountScoped: boolean;
  storageError: boolean;
};
const Context = createContext<Preference | null>(null);
export function IllustrativeModelPreferenceProvider({ children }: { children: React.ReactNode }) {
  const { session, authReady, demo } = useApp();
  const scope: IllustrativeModelScope = !authReady
    ? 'loading'
    : demo
      ? 'demo'
      : session?.user.id
        ? `account:${session.user.id}`
        : 'guest';
  const [store] = useState(() =>
    createIllustrativeModelPreferenceStore({
      getItem: async (key) =>
        Platform.OS === 'web' ? localStorage.getItem(key) : SecureStore.getItemAsync(key),
      setItem: async (key, value) => {
        if (Platform.OS === 'web') localStorage.setItem(key, value);
        else await SecureStore.setItemAsync(key, value);
      },
    }),
  );
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    void store.activate(scope);
  }, [scope, store]);
  const current = snapshot.scope === scope;
  return (
    <Context.Provider
      value={{
        ready: current && snapshot.ready,
        selection: current ? snapshot.selection : defaultIllustrativeModel,
        accountScoped: scope.startsWith('account:'),
        storageError: current && snapshot.storageError,
        setSelection: async (selection) => {
          // Ignore handlers left over from a screen belonging to another account.
          if (store.getSnapshot().scope === scope) await store.setSelection(selection);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useIllustrativeModelPreference() {
  const preference = useContext(Context);
  if (!preference) throw new Error('Illustrative model preference provider is missing');
  return preference;
}
