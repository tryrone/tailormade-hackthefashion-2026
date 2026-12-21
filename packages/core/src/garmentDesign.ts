import type { Garment } from './measurements.ts';

/** Declarative allowlist. No generated Python, URLs, arbitrary templates or materials. */
export const garmentDesignColours = {
  black: '#191B1F',
  brown: '#644332',
  navy: '#263D61',
  cream: '#E5D9BF',
  white: '#F5F3EE',
} as const;
export type GarmentDesignColour = keyof typeof garmentDesignColours;
export type GarmentDesign = {
  version: 1;
  top: null | { template: 'polo_short_sleeve'; colour: GarmentDesignColour; buttons: 2 | 3 };
  bottom: null | { template: 'trousers'; colour: GarmentDesignColour; leg: 'straight' | 'tapered' };
  dress?: {
    template: 'sleeveless_a_line';
    colour: GarmentDesignColour;
    neckline: 'round' | 'v';
    length: 'knee' | 'midi';
  };
  fabric: 'illustrative_medium_weight';
  hidden_details: 'plain_back_standard_seams';
  confirmed: true;
};
export function defaultGarmentDesign(garment: Garment): GarmentDesign {
  return {
    version: 1,
    top:
      garment === 'trousers' || garment === 'dress'
        ? null
        : { template: 'polo_short_sleeve', colour: 'black', buttons: 3 },
    bottom:
      garment === 'shirt' || garment === 'dress'
        ? null
        : { template: 'trousers', colour: 'brown', leg: 'tapered' },
    ...(garment === 'dress'
      ? {
          dress: {
            template: 'sleeveless_a_line' as const,
            colour: 'navy' as const,
            neckline: 'round' as const,
            length: 'midi' as const,
          },
        }
      : {}),
    fabric: 'illustrative_medium_weight',
    hidden_details: 'plain_back_standard_seams',
    confirmed: true,
  };
}
export function garmentDesignProblem(value: unknown, garment: Garment): string | null {
  const d = value as GarmentDesign | undefined;
  const exact = (v: unknown, keys: string[]) =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).sort().join() === [...keys].sort().join();
  if (
    !exact(d, [
      'version',
      'top',
      'bottom',
      'fabric',
      'hidden_details',
      'confirmed',
      ...(garment === 'dress' ? ['dress'] : []),
    ]) ||
    d?.version !== 1 ||
    d.confirmed !== true ||
    d.fabric !== 'illustrative_medium_weight' ||
    d.hidden_details !== 'plain_back_standard_seams'
  )
    return 'Confirm a supported design and the assumed fabric and hidden details.';
  if (garment === 'dress') {
    const dress = d.dress;
    return d.top !== null ||
      d.bottom !== null ||
      !exact(dress, ['template', 'colour', 'neckline', 'length']) ||
      dress?.template !== 'sleeveless_a_line' ||
      !Object.hasOwn(garmentDesignColours, dress.colour) ||
      !['round', 'v'].includes(dress.neckline) ||
      !['knee', 'midi'].includes(dress.length)
      ? 'Choose a solid sleeveless A-line dress, round or V neckline, and knee or midi length.'
      : null;
  }
  if (
    (garment === 'trousers') !== (d.top === null) ||
    (garment === 'shirt') !== (d.bottom === null)
  )
    return 'Choose the garments included in this order.';
  if (
    d.top !== null &&
    (!exact(d.top, ['template', 'colour', 'buttons']) ||
      d.top.template !== 'polo_short_sleeve' ||
      !Object.hasOwn(garmentDesignColours, d.top.colour) ||
      ![2, 3].includes(d.top.buttons))
  )
    return 'Only solid short-sleeve polos are supported by this template.';
  if (
    d.bottom !== null &&
    (!exact(d.bottom, ['template', 'colour', 'leg']) ||
      d.bottom.template !== 'trousers' ||
      !Object.hasOwn(garmentDesignColours, d.bottom.colour) ||
      !['straight', 'tapered'].includes(d.bottom.leg))
  )
    return 'Choose supported solid straight or tapered trousers.';
  return null;
}
