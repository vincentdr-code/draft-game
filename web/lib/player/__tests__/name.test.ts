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
  it('allows more real names and does not match across words', () => {
    for (const ok of ['Dick Butkus', 'Dick Vermeil', 'Ash Itkin', 'Spicer', 'Cumming', 'Matt Cassel', 'Kaepernick']) {
      expect(validateDisplayName(ok)).toBe(ok);
    }
  });
  it('rejects bad lengths and characters', () => {
    for (const bad of ['a', 'x'.repeat(17), '<script>', 'tab\tname', 'emoji \u{1F600}', 42, null]) {
      expect(() => validateDisplayName(bad)).toThrow();
    }
  });
  it('rejects profanity, including spaced and digit-swapped spellings', () => {
    for (const bad of ['fuck', 'F U C K', 'sh1t head', 'a55hole', 'big ass', 'dickhead', 'Cocksucker', 'chink', 'retard', 'twat', 'dildo', 'jizz', 'wank', 'kkk', 'kike', 'spic', 'fag', 'fags', 'dyke', 'slut', 'cum', 'tits', 'porn', 'pedo', 'nazis', 'rapist', 'rapes', 'raped', 's h i t', 'C U M', 'S L U T', 'A S S', 'f.u.c.k']) {
      expect(() => validateDisplayName(bad)).toThrow(/different name/);
    }
  });
});
