type Submission = { label: string; startedAt: number };

let current: Submission | null = null;
const listeners = new Set<() => void>();

function update(submission: Submission | null) {
  current = submission;
  listeners.forEach((listener) => listener());
}

export const submissionLoading = {
  getSnapshot: () => current,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  clear: () => update(null),
  async run<T>(label: string, work: () => Promise<T>): Promise<T> {
    const submission = { label, startedAt: Date.now() };
    update(submission);
    try {
      return await work();
    } finally {
      if (current === submission) update(null);
    }
  },
};
