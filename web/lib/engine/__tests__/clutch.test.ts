import { describe, expect, it } from 'vitest';
import { gradeMeter, greenHalfWidth, isLateAndClose, makeZones } from '../clutch';
import { createRng } from '../rng';
import { makeTeam } from './fixtures';

describe('greenHalfWidth', () => {
  it('scales from 0.03 at rating 40 to 0.13 at rating 99', () => {
    expect(greenHalfWidth(40)).toBeCloseTo(0.03);
    expect(greenHalfWidth(99)).toBeCloseTo(0.13);
  });
  it('clamps ratings outside 40..99 and adds a bonus', () => {
    expect(greenHalfWidth(120)).toBeCloseTo(0.13);
    expect(greenHalfWidth(10)).toBeCloseTo(0.03);
    expect(greenHalfWidth(40, 0.05)).toBeCloseTo(0.08);
  });
});

describe('gradeMeter', () => {
  const zone = { center: 0.5, green: 0.05, yellow: 0.17 };
  it('grades by distance from center', () => {
    expect(gradeMeter(zone, 0.52)).toBe('GREEN');
    expect(gradeMeter(zone, 0.6)).toBe('YELLOW');
    expect(gradeMeter(zone, 0.9)).toBe('MISS');
  });
  it('treats no tap as a miss', () => {
    expect(gradeMeter(zone, null)).toBe('MISS');
  });
});

describe('isLateAndClose', () => {
  it('is true in the last 2 minutes of the 4th within 8 points', () => {
    expect(isLateAndClose(3500, 4, -4)).toBe(true);
  });
  it('is false when the game is not close or not late', () => {
    expect(isLateAndClose(3500, 4, 14)).toBe(false);
    expect(isLateAndClose(3000, 4, 0)).toBe(false);
  });
  it('is always true in overtime', () => {
    expect(isLateAndClose(3600, 5, 0)).toBe(true);
  });
});

describe('makeZones', () => {
  it('uses QB for aggressive and RB for conservative on offense, sharing one center', () => {
    const team = makeTeam('A', 70, 'AIR_RAID'); // QB 75, RB 70
    const zones = makeZones(createRng(1), team, 'offense', 0);
    expect(zones.AGGRESSIVE.center).toBe(zones.CONSERVATIVE.center);
    expect(zones.AGGRESSIVE.green).toBeGreaterThan(zones.CONSERVATIVE.green);
    expect(zones.AGGRESSIVE.center).toBeGreaterThanOrEqual(0.3);
    expect(zones.AGGRESSIVE.center).toBeLessThanOrEqual(0.8);
  });
  it('applies the bonus only to the offense AGGRESSIVE (QB) zone', () => {
    const team = makeTeam('A', 70); // BALANCED: QB 72, RB 72
    const zones = makeZones(createRng(1), team, 'offense', 0.05);
    expect(zones.AGGRESSIVE.green).toBeCloseTo(greenHalfWidth(72) + 0.05);
    expect(zones.CONSERVATIVE.green).toBeCloseTo(greenHalfWidth(72));
  });
  it('gives no bonus to either defense zone', () => {
    const team = makeTeam('A', 70); // D/ST 70 + 2 = 72
    const zones = makeZones(createRng(1), team, 'defense', 0.05);
    expect(zones.AGGRESSIVE.green).toBeCloseTo(greenHalfWidth(72));
    expect(zones.CONSERVATIVE.green).toBeCloseTo(greenHalfWidth(72));
  });
});
