import { describe, expect, it } from 'vitest';
import { validateDisplayName } from '../name';

describe('validateDisplayName', () => {
  it('trims and collapses spaces', () => {
    expect(validateDisplayName('  Mike   D ')).toBe('Mike D');
  });
  it('allows real football names that contain short blocked words', () => {
    expect(validateDisplayName('Dickerson 29')).toBe('Dickerson 29');
    expect(validateDisplayName('Hancock')).toBe('Hancock');
    expect(validateDisplayName('Cassel')).toBe('Cassel');
  });
  it('rejects bad lengths and characters', () => {
    for (const bad of ['a', 'x'.repeat(17), '<script>', 'tab\tname', 'emoji \u{1F600}', 42, null]) {
      expect(() => validateDisplayName(bad)).toThrow();
    }
  });
  it('rejects profanity, including spaced and digit-swapped spellings', () => {
    for (const bad of ['fuck', 'F U C K', 'sh1t head', 'a55hole', 'Dick', 'big ass']) {
      expect(() => validateDisplayName(bad)).toThrow(/different name/);
    }
  });
});
