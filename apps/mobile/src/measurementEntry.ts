import {
  fromCm,
  measurements,
  toCm,
  validateMeasurements,
  type MeasurementKey,
  type MeasurementValues,
  type Unit,
} from '@tailormade/core';

export const measurementKeys = Object.keys(measurements) as MeasurementKey[];
export const measurementSources = {
  own_tailor: 'My tailor',
  self: 'Myself',
  helper: 'A helper',
} as const;

/** Empty entries stay missing. Never invent a measurement or change the core range. */
export function readMeasurementEntry(key: MeasurementKey, text: string, unit: Unit) {
  const trimmed = text.trim().replace(',', '.');
  if (!trimmed) return { value: undefined };
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed))
    return { error: 'Enter a number, such as 42 or 42.5.' };
  const value = toCm(Number(trimmed), unit);
  if (validateMeasurements({ [key]: value }).length) {
    // Round down so the displayed inch limit itself remains within the cm limit.
    const maximum =
      unit === 'cm' ? measurements[key][3] : Math.floor((measurements[key][3] / 2.54) * 100) / 100;
    return {
      error: `Enter more than 0 and no more than ${maximum} ${unit}. Check your tape and unit.`,
    };
  }
  return { value };
}

export function measurementEntryText(values: MeasurementValues, key: MeasurementKey, unit: Unit) {
  const value = values[key];
  return value === undefined ? '' : String(fromCm(value, unit));
}

/** Only a deliberately edited entry is converted. Switching units cannot round saved cm. */
export function applyMeasurementEntry(
  values: MeasurementValues,
  key: MeasurementKey,
  value: number | undefined,
) {
  const next = { ...values };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}
