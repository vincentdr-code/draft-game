import { describe, expect, it } from 'vitest';
import { previousWeek, weekKey } from '../week';

describe('weekKey', () => {
  it('rolls over at Monday 06:00 New York time (winter)', () => {
    expect(weekKey(new Date('2026-11-30T11:00:00Z'))).toBe('2026-11-30'); // Mon 06:00 EST
    expect(weekKey(new Date('2026-11-30T10:59:00Z'))).toBe('2026-11-23'); // Mon 05:59 EST
    expect(weekKey(new Date('2026-12-03T15:00:00Z'))).toBe('2026-11-30'); // Thursday
  });

  it('rolls over at Monday 06:00 New York time (summer)', () => {
    expect(weekKey(new Date('2026-07-06T10:00:00Z'))).toBe('2026-07-06'); // Mon 06:00 EDT
    expect(weekKey(new Date('2026-07-06T09:59:00Z'))).toBe('2026-06-29');
  });

  it('steps back one week', () => {
    expect(previousWeek('2026-11-30')).toBe('2026-11-23');
    expect(previousWeek('2027-01-04')).toBe('2026-12-28');
  });
});
