/** Approved motion-review contract. Presentation never gates business actions. */
export const motion = {
  feedback: 140,
  selection: 180,
  tab: 220,
  navigation: 260,
  card: 280,
  sheet: 350,
  message: 220,
  reveal: 200,
  progress: 600,
  chart: 500,
  workloadRing: 700,
  stagger: 60,
  brand: 1600,
  brandWelcome: 3200,
  brandHold: 450,
  brandExit: 300,
  pressScale: 0.97,
} as const;

/** Matches cubic-bezier(.2,.8,.2,1) in the approved web prototype. */
export const motionCurve = [0.2, 0.8, 0.2, 1] as const;
