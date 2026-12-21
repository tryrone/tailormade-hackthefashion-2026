export type GuideRole = 'customer' | 'tailor';
export type GuideStep = { title: string; detail: string };
export const taskGuides = {
  'customer-request': {
    role: 'customer',
    title: 'Ask for a price',
    steps: [
      {
        title: 'Add the outfit photo',
        detail: 'Use a clear photo of the whole outfit. Keep the neckline and hem in the picture.',
      },
      {
        title: 'Check the needed details',
        detail:
          'Review your measurements, delivery details and preferred date. You can change a mistake before sending.',
      },
      {
        title: 'Check and send',
        detail:
          'Read the summary, then choose Send request for price. This asks for a price. It does not take payment.',
      },
    ],
  },
  'customer-price': {
    role: 'customer',
    title: 'Check your price',
    steps: [
      {
        title: 'Check what will be made',
        detail:
          'Read the design, fabric, measurements and delivery dates. Ask for help if anything is wrong.',
      },
      {
        title: 'Check the full amount',
        detail: 'Look at the total, delivery fee and payment terms before you agree.',
      },
      {
        title: 'Decide when you are ready',
        detail:
          'Accepting a price and paying are separate actions. This guide does not accept or pay for you.',
      },
    ],
  },
  'customer-preview': {
    role: 'customer',
    title: 'Understand picture previews',
    steps: [
      {
        title: 'Choose a starting model',
        detail:
          'A standard model is a picture guide. It does not replace the measurements your tailor needs.',
      },
      {
        title: 'Read the preview permission',
        detail:
          'FASHN receives the outfit photo and a picture of the model. Check the permission and any price before making a preview.',
      },
      {
        title: 'Treat it as a picture',
        detail:
          'The AI picture may change details or body shape. It does not show the real fit. A preview is optional and does not approve your price.',
      },
    ],
  },
  'tailor-jobs': {
    role: 'tailor',
    title: 'Take a job and send a price',
    steps: [
      {
        title: 'Read the job first',
        detail:
          'Check the outfit photo, measurements and requested date. Accept only if you can take the job.',
      },
      {
        title: 'Send your price to Studio',
        detail:
          'Separate materials from your pay for making. Studio is the team that checks work and prices before the customer receives them.',
      },
      {
        title: 'Wait before starting',
        detail:
          'Accepting a job is not permission to start. Check the payment and work instructions in the job. Ask Studio if anything is unclear.',
      },
    ],
  },
  'tailor-work': {
    role: 'tailor',
    title: 'Make and finish a job',
    steps: [
      {
        title: 'Check that you may start',
        detail:
          'Use the job’s payment and work status. A receipt photo alone does not prove payment was checked.',
      },
      {
        title: 'Keep the job updated',
        detail:
          'Add progress photos. Ask for approval before changing the design, price or date. Check who can see a message before sending.',
      },
      {
        title: 'Send for inspection',
        detail:
          'Inspection still needs to happen after you send the outfit. Follow any correction instructions. Ready for delivery is not the same as delivered.',
      },
    ],
  },
  'tailor-money': {
    role: 'tailor',
    title: 'Understand your money',
    steps: [
      {
        title: 'Materials money',
        detail:
          'This money is for fabric and other approved materials. It is separate from your income.',
      },
      {
        title: 'Your pay for making',
        detail:
          'Check the agreed making amount and the transfers already recorded. Remaining pay may depend on inspection and Studio checks.',
      },
      {
        title: 'Ask about a missing payment',
        detail:
          'Open the job’s payment details and contact Studio. A recorded payment is a record, not a new transfer from this app.',
      },
    ],
  },
} as const satisfies Record<
  string,
  { role: GuideRole; title: string; steps: readonly GuideStep[] }
>;
export type TaskGuideId = keyof typeof taskGuides;
export type GuideStatus = 'unseen' | 'skipped' | 'completed';
export type GuideScope = 'guest' | 'demo' | `account:${string}`;
export function guideIdsForRole(role: GuideRole): TaskGuideId[] {
  return (Object.keys(taskGuides) as TaskGuideId[]).filter((id) => taskGuides[id].role === role);
}
export function isTaskGuideId(value: unknown): value is TaskGuideId {
  return typeof value === 'string' && Object.hasOwn(taskGuides, value);
}
export function guidePreferenceKey(scope: GuideScope, guide: TaskGuideId): string | null {
  if (!scope.startsWith('account:')) return null;
  const account = Array.from(scope.slice(8), (c) => c.codePointAt(0)!.toString(16)).join('_');
  return `tailormade.guide.v1.${account}.${taskGuides[guide].role}.${guide}`;
}
export function parseGuideStatus(value: string | null): GuideStatus {
  return value === 'skipped' || value === 'completed' ? value : 'unseen';
}
/** Each key has a serialized write queue. Guide progress never contains task or personal data. */
export function createGuideProgressStore(storage: {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}) {
  const pending = new Map<string, Promise<void>>();
  const session = new Map<string, GuideStatus>();
  return {
    async read(scope: GuideScope, guide: TaskGuideId): Promise<GuideStatus> {
      const key = guidePreferenceKey(scope, guide);
      if (!key) return session.get(`${scope}:${guide}`) ?? 'unseen';
      await pending.get(key);
      return parseGuideStatus(await storage.getItem(key));
    },
    async write(scope: GuideScope, guide: TaskGuideId, status: Exclude<GuideStatus, 'unseen'>) {
      const key = guidePreferenceKey(scope, guide);
      if (!key) {
        session.set(`${scope}:${guide}`, status);
        return;
      }
      const next = (pending.get(key) ?? Promise.resolve())
        .catch(() => {})
        .then(() => storage.setItem(key, status));
      pending.set(key, next);
      try {
        await next;
      } finally {
        if (pending.get(key) === next) pending.delete(key);
      }
    },
  };
}
