import { describe, expect, it } from 'vitest';
import { sampleMatch, tryOnDemoPhase } from '../apps/mobile/src/tryOnDemo';

describe('optional try-on demo', () => {
  it('only begins from idle or an explicit retry, and ignores repeated starts', () => {
    expect(tryOnDemoPhase('idle', 'start')).toBe('generating');
    expect(tryOnDemoPhase('generating', 'start')).toBe('generating');
    expect(tryOnDemoPhase('ready', 'start')).toBe('ready');
    expect(tryOnDemoPhase('unavailable', 'start')).toBe('generating');
  });
  it('only resolves a pending generation', () => {
    expect(tryOnDemoPhase('generating', 'ready')).toBe('ready');
    expect(tryOnDemoPhase('generating', 'unavailable')).toBe('unavailable');
    expect(tryOnDemoPhase('idle', 'ready')).toBe('idle');
    expect(tryOnDemoPhase('unavailable', 'ready')).toBe('unavailable');
  });
  it('has a clearly marked sample match and a no-match outcome', () => {
    expect(sampleMatch('M')).toMatchObject({ size: 'M', catalog: 'demo' });
    expect(sampleMatch('XL')).toBeNull();
  });
});
