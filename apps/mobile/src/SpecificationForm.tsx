import React from 'react';
import type { Specification } from '@tailormade/core';
import { Field } from './ui';
import { DateField, localDate, parseDate } from './DateField';
export const emptySpec: Specification = {
  fabric: '',
  colour: '',
  cut: '',
  fit: 'regular',
  details: '',
  production_date: '',
  delivery_start: '',
  delivery_end: '',
};
const labels: Record<keyof Specification, string> = {
  fabric: 'Fabric and swatch details',
  colour: 'Colour',
  cut: 'Cut and construction',
  fit: 'Agreed fit',
  details: 'Key details and differences from reference',
  production_date: 'Production completion',
  delivery_start: 'Delivery window start',
  delivery_end: 'Delivery window end',
};

export function quoteSpecificationError(spec: Specification) {
  const missing = (Object.keys(labels) as (keyof Specification)[]).find(
    (key) => !String(spec[key] ?? '').trim(),
  );
  if (missing) return `Fill in ${labels[missing]} before checking your price.`;

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const lagosDate = ['year', 'month', 'day']
    .map((type) => today.find((part) => part.type === type)?.value)
    .join('-');
  if (!parseDate(spec.production_date) || spec.production_date < lagosDate)
    return 'Choose today or a later date for production completion.';
  if (!parseDate(spec.delivery_start) || spec.delivery_start < spec.production_date)
    return 'Choose a delivery start date on or after production completion.';
  if (!parseDate(spec.delivery_end) || spec.delivery_end < spec.delivery_start)
    return 'Choose a delivery end date on or after the delivery start.';
  return null;
}

export function SpecificationForm({
  value,
  onChange,
}: {
  value: Specification;
  onChange: (s: Specification) => void;
}) {
  return (
    <>
      {(Object.keys(labels) as (keyof Specification)[]).map((key) =>
        key === 'production_date' || key === 'delivery_start' || key === 'delivery_end' ? (
          <DateField
            key={key}
            label={labels[key]}
            value={value[key]}
            minimum={
              key === 'delivery_end'
                ? value.delivery_start || value.production_date
                : key === 'delivery_start'
                  ? value.production_date
                  : localDate(new Date())
            }
            onChangeText={(text) => onChange({ ...value, [key]: text })}
          />
        ) : (
          <Field
            key={key}
            label={labels[key]}
            value={value[key]}
            hint={
              key === 'details'
                ? 'Required. Describe what the work includes and any agreed changes.'
                : undefined
            }
            onChangeText={(text) => onChange({ ...value, [key]: text })}
          />
        ),
      )}
    </>
  );
}
