import type { GuideRole } from './taskGuides';

export type TourStatus = 'unseen' | 'shown' | 'skipped' | 'completed';
export type TourTargetId = 'index' | 'measurements' | 'orders' | 'earnings';
export const guidedTours = {
  customer: [
    {
      target: 'index',
      label: 'Home',
      title: 'Start with your outfit photo',
      detail:
        'From Home, choose Ask for a price. Add a clear photo, check the details, then send your request. No payment is taken.',
    },
    {
      target: 'measurements',
      label: 'My fit',
      title: 'Keep your measurements in My fit',
      detail:
        'Add your tape measurements here or update them later. A picture preview is optional and does not replace your measurements.',
    },
    {
      target: 'orders',
      label: 'Orders',
      title: 'Follow your outfit in Orders',
      detail:
        'Check the price, design and dates before agreeing or paying. Follow progress here. You can replay this tour from Help in Account.',
    },
  ],
  tailor: [
    {
      target: 'index',
      label: 'Today',
      title: 'Find your next step in Today',
      detail:
        'Your workroom shows assigned work and what needs your attention. Read the outfit photo, measurements and date before accepting a job.',
    },
    {
      target: 'orders',
      label: 'Jobs',
      title: 'Manage your work in Jobs',
      detail:
        'Read the job and send your price to Studio. Accepting a job is not permission to start. Follow its payment and work instructions, then send the finished outfit for inspection.',
    },
    {
      target: 'earnings',
      label: 'Money',
      title: 'Check materials and making pay in Money',
      detail:
        'Materials money is separate from your pay for making. These are payment records, not new transfers. You can replay this tour from Help in Account.',
    },
  ],
} as const satisfies Record<
  GuideRole,
  readonly { target: TourTargetId; label: string; title: string; detail: string }[]
>;

/** Deliberately independent of the old device-wide welcome and optional task-guide keys. */
export function guidedTourKey(accountId: string, role: GuideRole): string {
  const account = Array.from(accountId, (c) => c.codePointAt(0)!.toString(16)).join('_');
  return `tailormade.guided-tour.v1.${account}.${role}`;
}
export function parseTourStatus(value: string | null): TourStatus {
  return value === 'shown' || value === 'skipped' || value === 'completed' ? value : 'unseen';
}
export function shouldOfferTour(input: {
  accountId: string | null;
  home: boolean;
  active: boolean;
  loaded: boolean;
  status: TourStatus;
}) {
  return Boolean(
    input.accountId && input.home && input.active && input.loaded && input.status === 'unseen',
  );
}

/** Serializes rapid Show/Skip/Finish events and never downgrades a finished tour on replay. */
export function createTourProgressStore(storage: {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}) {
  const pending = new Map<string, Promise<void>>();
  const observed = new Map<string, TourStatus>();
  const rank: Record<TourStatus, number> = { unseen: 0, shown: 1, skipped: 2, completed: 3 };
  return {
    async read(key: string): Promise<TourStatus> {
      await pending.get(key)?.catch(() => {});
      const value = parseTourStatus(await storage.getItem(key));
      // In-memory acknowledgement prevents loops if a write failed this session.
      const current = observed.get(key) ?? 'unseen';
      const status = rank[current] > rank[value] ? current : value;
      observed.set(key, status);
      return status;
    },
    async write(key: string, value: Exclude<TourStatus, 'unseen'>) {
      const current = observed.get(key) ?? 'unseen';
      const status = rank[current] > rank[value] ? current : value;
      observed.set(key, status);
      const next = (pending.get(key) ?? Promise.resolve())
        .catch(() => {})
        .then(async () => {
          // A manual replay may start before the initial SecureStore read has resolved.
          // Read the durable value before writing so it cannot erase an earlier completion.
          const saved = parseTourStatus(await storage.getItem(key));
          const nextStatus = rank[saved] > rank[status] ? saved : status;
          const latest = observed.get(key) ?? 'unseen';
          if (rank[nextStatus] > rank[latest]) observed.set(key, nextStatus);
          await storage.setItem(key, nextStatus);
        });
      pending.set(key, next);
      try {
        await next;
      } finally {
        if (pending.get(key) === next) pending.delete(key);
      }
    },
  };
}

export type TourRect = { x: number; y: number; width: number; height: number };
export function visibleTourTarget(rect: TourRect, width: number, height: number): boolean {
  return (
    Object.values(rect).every(Number.isFinite) &&
    rect.width > 0 &&
    rect.height > 0 &&
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= width + 1 &&
    rect.y + rect.height <= height + 1
  );
}
