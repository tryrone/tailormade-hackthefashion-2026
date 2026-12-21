import { describe, expect, it } from 'vitest';
import { selectedClothsyForm } from '../apps/mobile/src/selectedClothsyModel';
import {
  clothsyPublicFailure,
  clothsyResultUrl,
  clothsySelectedAccountAllowed,
  parseClothsyInput,
} from '../supabase/functions/_shared/clothsySelected';
describe('gallery-driven Clothsy flow', () => {
  it('only authorizes the personal staging tester and a second exact, unexpired judge ID', () => {
    const judge = '27d3a240-9098-43e2-b230-534986b9ac38';
    const tester = 'ba3dd2a9-b4ba-4c93-86bc-5b584b447c08';
    const other = '929a7de6-3234-4802-a5a4-5fad28e6d78a';
    const end = '2027-01-09T00:00:00Z';
    const during = Date.parse('2027-01-08T23:59:59Z');
    expect(clothsySelectedAccountAllowed(tester, tester)).toBe(true);
    expect(clothsySelectedAccountAllowed(judge, tester, judge, end, during)).toBe(true);
    expect(clothsySelectedAccountAllowed(other, tester, judge, end, during)).toBe(false);
    expect(clothsySelectedAccountAllowed(judge, tester, judge)).toBe(false);
    expect(clothsySelectedAccountAllowed(judge, tester, judge, 'invalid', during)).toBe(false);
    expect(clothsySelectedAccountAllowed(judge, tester, judge, end, Date.parse(end))).toBe(false);
    expect(clothsySelectedAccountAllowed(tester, tester, judge, end, Date.parse(end))).toBe(true);
  });
  it('honors the saved My Fit form and does not substitute a model', () => {
    expect(selectedClothsyForm('masculine', null, 'male')).toBe('masculine');
    expect(selectedClothsyForm(null, null, 'male')).toBe('masculine');
    expect(selectedClothsyForm(null, null, 'female')).toBe('feminine');
    expect(selectedClothsyForm(null, null, null)).toBeNull();
    expect(selectedClothsyForm('feminine', 'masculine', 'male')).toBe('masculine');
  });
  it('only accepts bounded PNG/JPEG input and rejects fake formats or source URLs', () => {
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...Array(12).fill(0)]);
    expect(
      parseClothsyInput('data:image/png;base64,' + Buffer.from(png).toString('base64')).type,
    ).toBe('image/png');
    expect(() => parseClothsyInput('https://example.com/person.png')).toThrow();
    expect(() =>
      parseClothsyInput('data:image/jpeg;base64,' + Buffer.from(png).toString('base64')),
    ).toThrow();
    expect(() => parseClothsyInput('data:image/png;base64,' + 'A'.repeat(2_100_000))).toThrow();
  });
  it('locks result images to Clothsy and distinguishes a rejected model from a rejected garment', () => {
    expect(clothsyResultUrl('https://api.clothsyai.fabricvton.com/i/example')).toBeTruthy();
    expect(clothsyResultUrl('https://example.org/i/example')).toBeNull();
    expect(clothsyResultUrl('https://api.clothsyai.fabricvton.com/api/v1/account')).toBeNull();
    expect(clothsyPublicFailure('PERSON_PHOTO_REJECTED')).toBe('model_rejected');
    expect(clothsyPublicFailure('GARMENT_REJECTED')).toBe('garment_rejected');
  });
});
