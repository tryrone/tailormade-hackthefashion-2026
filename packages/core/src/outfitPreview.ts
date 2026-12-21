import {
  missingMeasurements,
  relevantMeasurements,
  type Garment,
  type MeasurementValues,
} from './measurements.ts';
export const previewColours = {
  charcoal: '#30343B',
  cream: '#E5D9BF',
  terracotta: '#AE503A',
  navy: '#263D61',
  sage: '#788C78',
  white: '#F5F3EE',
} as const;
export type PreviewColour = keyof typeof previewColours;
export type OutfitPreview = {
  version: 1;
  model: 'hm08-shaped-v1';
  form: 'masculine' | 'feminine';
  garment: Garment;
  fit: 'fitted' | 'regular' | 'relaxed' | 'oversized';
  colour: PreviewColour;
  measurements: MeasurementValues;
};
export function previewProblem(values: MeasurementValues, garment: Garment): string | null {
  if (!values.height || missingMeasurements(values, garment).length)
    return 'Save your height and the required outfit measurements to preview this outfit.';
  if (values.height < 140 || values.height > 210)
    return 'The preview currently supports heights from 140–210 cm. You can still send your outfit request.';
  // Deliberately bounded template envelope. Ordering accepts the wider measurement range.
  const ranges: Partial<Record<keyof MeasurementValues, [number, number]>> = {
    neck: [28, 50],
    chest: [70, 140],
    waist: [55, 130],
    abdomen: [60, 140],
    hip: [75, 145],
    shoulder: [32, 58],
    back: [30, 60],
    sleeve: [42, 80],
    upperArm: [20, 50],
    wrist: [12, 28],
    thigh: [38, 85],
    knee: [26, 55],
    calf: [25, 55],
    ankle: [16, 36],
    inseam: [55, 100],
    outseam: [75, 125],
    crotch: [18, 40],
  };
  const required = relevantMeasurements(values, garment);
  for (const [key, value] of Object.entries(required)) {
    const range = ranges[key as keyof MeasurementValues];
    if (!Number.isFinite(value) || (range && (value! < range[0] || value! > range[1])))
      return 'Your proportions are outside the current preview range. You can still send your outfit request.';
  }
  if (values.inseam && values.outseam && values.inseam >= values.outseam - 10)
    return 'Check your inseam and outseam before previewing. You can still send your request.';
  return null;
}
export function createOutfitPreview(
  values: MeasurementValues,
  form: OutfitPreview['form'],
  garment: Garment,
  fit: OutfitPreview['fit'],
  colour: PreviewColour,
): OutfitPreview {
  const problem = previewProblem(values, garment);
  if (problem) throw new Error(problem);
  return {
    version: 1,
    model: 'hm08-shaped-v1',
    form,
    garment,
    fit,
    colour,
    measurements: { ...relevantMeasurements(values, garment), height: values.height },
  };
}
