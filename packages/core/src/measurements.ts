export const measurements = {
  height: [
    'Height',
    'Stand barefoot against a wall. Measure from the floor to the top of your head.',
    'torso',
    230,
  ],
  neck: ['Neck', 'Around the base of the neck, with the tape level.', 'torso', 80],
  chest: [
    'Chest / bust',
    'Around the fullest chest or bust; keep the tape level and breathe normally.',
    'torso',
    200,
  ],
  waist: [
    'Natural waist',
    'Around the natural waist crease, without pulling the tape tight.',
    'torso',
    200,
  ],
  abdomen: ['Abdomen', 'Around the fullest part of the belly, with relaxed posture.', 'torso', 220],
  hip: ['Hip / seat', 'Around the fullest part of the hips and seat, feet together.', 'torso', 220],
  shoulder: ['Shoulder width', 'Across the back, shoulder bone to shoulder bone.', 'torso', 90],
  back: [
    'Back length',
    'From the prominent bone at the base of the neck to the natural waist.',
    'torso',
    100,
  ],
  sleeve: [
    'Sleeve length',
    'From the shoulder bone over a slightly bent elbow to the wrist bone.',
    'arms',
    110,
  ],
  upperArm: ['Upper arm', 'Around the fullest upper arm, with arm relaxed.', 'arms', 90],
  wrist: ['Wrist', 'Around the wrist bone, snug but not tight.', 'arms', 50],
  thigh: ['Thigh / lap', 'Around the fullest upper thigh, just below the crotch.', 'legs', 120],
  knee: ['Knee', 'Around the centre of the knee while standing relaxed.', 'legs', 90],
  calf: ['Calf', 'Around the fullest part of the lower leg.', 'legs', 90],
  ankle: ['Ankle', 'Around the ankle just above the ankle bone.', 'legs', 60],
  inseam: [
    'Inseam',
    'From the crotch to the ankle along the inside leg. Ask a helper.',
    'legs',
    140,
  ],
  outseam: ['Outseam', 'From the natural waist to the ankle along the outside leg.', 'legs', 170],
  crotch: [
    'Crotch depth',
    'Seated upright on a firm chair: vertically from the natural waist to the seat.',
    'legs',
    70,
  ],
  foot: [
    'Foot length · optional',
    'Standing on paper, measure heel to longest toe. Not needed for pilot garments.',
    'legs',
    50,
  ],
} as const;
export type MeasurementKey = keyof typeof measurements;
export type MeasurementValues = Partial<Record<MeasurementKey, number>>;
export type Garment = 'shirt' | 'trousers' | 'matching_set' | 'dress';
export type Unit = 'cm' | 'in';
export const requiredMeasurements: Record<Garment, MeasurementKey[]> = {
  dress: ['neck', 'chest', 'waist', 'abdomen', 'hip', 'shoulder', 'back', 'upperArm'],
  shirt: ['neck', 'chest', 'waist', 'abdomen', 'shoulder', 'back', 'sleeve', 'upperArm', 'wrist'],
  trousers: [
    'waist',
    'abdomen',
    'hip',
    'thigh',
    'knee',
    'calf',
    'ankle',
    'inseam',
    'outseam',
    'crotch',
  ],
  matching_set: [
    'neck',
    'chest',
    'waist',
    'abdomen',
    'hip',
    'shoulder',
    'back',
    'sleeve',
    'upperArm',
    'wrist',
    'thigh',
    'knee',
    'calf',
    'ankle',
    'inseam',
    'outseam',
    'crotch',
  ],
};
export const toCm = (value: number, unit: Unit) =>
  Math.round(value * (unit === 'in' ? 2.54 : 1) * 100) / 100;
export const fromCm = (value: number, unit: Unit) =>
  Math.round((value / (unit === 'in' ? 2.54 : 1)) * 100) / 100;
export function validateMeasurements(values: MeasurementValues) {
  return Object.entries(values).flatMap(([key, value]) => {
    const definition = measurements[key as MeasurementKey];
    return !definition || !Number.isFinite(value) || value <= 0 || value > definition[3]
      ? [`Check ${definition?.[0] ?? key}: enter a positive measurement in the supported range.`]
      : [];
  });
}
export const missingMeasurements = (values: MeasurementValues, garment: Garment) =>
  requiredMeasurements[garment].filter((key) => !values[key]);
export const relevantMeasurements = (values: MeasurementValues, garment: Garment) =>
  Object.fromEntries(requiredMeasurements[garment].map((key) => [key, values[key]]));
export function nextReminder(confirmedAt: string) {
  const date = new Date(confirmedAt);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 3);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date;
}
