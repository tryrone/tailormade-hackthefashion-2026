export type MotionSettings = {
  systemReady: boolean;
  systemReduced: boolean;
  reduced: boolean;
};
/** Motion is on once the OS preference is known. Legacy app overrides are ignored, not erased. */
export function createMotionPreferenceStore() {
  let snapshot: MotionSettings = {
    systemReady: false,
    systemReduced: true,
    reduced: true,
  };
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setSystemReduced(value: boolean) {
      if (snapshot.systemReady && snapshot.systemReduced === value) return;
      snapshot = { systemReady: true, systemReduced: value, reduced: value };
      listeners.forEach((listener) => listener());
    },
  };
}
