// OTA reload must never race an authoritative write or an external checkout.
let active = 0;
const listeners = new Set<() => void>();
export const activity = {
  getSnapshot: () => active,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  async run<T>(fn: () => Promise<T>): Promise<T> {
    active++;
    listeners.forEach((fn) => fn());
    try {
      return await fn();
    } finally {
      active--;
      listeners.forEach((fn) => fn());
    }
  },
};
