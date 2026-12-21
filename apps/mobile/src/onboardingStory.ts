export type IntroRole = 'customer' | 'tailor';
export type IntroScene = 'photo-request' | 'measurements-model' | 'price-progress';
export const onboardingScenes = {
  customer: [
    {
      id: 'photo-request',
      title: 'Made for you.',
      detail: 'That look you saved? Let’s find it, or make something that’s entirely you.',
      illustration:
        'Illustrative outfit cards emerge from an unfolding peach fabric panel. Find a ready-made option or request custom making.',
    },
    {
      id: 'measurements-model',
      title: 'A little more\nyou.',
      detail:
        'Your measurements. Your favourite details. A personal space for the things that make your style yours.',
      illustration:
        'A friendly stylist and garment illustration, connected by a measuring-tape curve. Illustrations do not predict your body or garment fit.',
    },
    {
      id: 'price-progress',
      title: 'Good things.\nGood hands.',
      detail: 'Review the options, agree the details, and keep every little update together.',
      illustration:
        'An illustrated outfit surrounded by the ideas, choices and updates that shape an outfit journey. No order or payment has been made.',
    },
  ],
  tailor: [
    {
      id: 'photo-request',
      title: 'Your craft.\nA little more space.',
      detail: 'A calmer home for your briefs, conversations and the good things you’re making.',
      illustration:
        'Illustrative garment cards emerging from a fabric panel introduce the workroom.',
    },
    {
      id: 'measurements-model',
      title: 'It’s all in\nthe details.',
      detail:
        'The agreed design and saved measurement snapshot, right beside the outfit. Ready when you are.',
      illustration:
        'A garment and stylist illustration represent the production brief. The actual approved measurements guide making.',
    },
    {
      id: 'price-progress',
      title: 'Good work.\nClearly recorded.',
      detail:
        'Keep your updates and payment records together. Start only when the job says you may.',
      illustration:
        'An outfit illustration and workroom labels represent a clear production journey, not permission to start a real job.',
    },
  ],
} as const satisfies Record<
  IntroRole,
  readonly { id: IntroScene; title: string; detail: string; illustration: string }[]
>;
