import { describe, expect, it } from 'vitest';
import { aiOffCall } from '../ai';
import { POWER_SIDE, powerEffect } from '../powers';
import { createRng } from '../rng';

describe('powers', () => {
  it('maps each scheme to the side it is used on', () => {
    expect(POWER_SIDE).toEqual({ AIR_RAID: 'offense', GROUND_POUND: 'defense', BALANCED: 'offense', DEFENSIVE: 'defense' });
  });
  it('gives each power its effect', () => {
    expect(powerEffect('AIR_RAID')).toEqual({ mods: { tdMult: 1.6 }, meterBonus: 0.05 });
    expect(powerEffect('GROUND_POUND').mods.capAtFieldGoal).toBe(true);
    expect(powerEffect('BALANCED').mods.clockMult).toBe(0.5);
    expect(powerEffect('DEFENSIVE').mods.turnoverMult).toBe(2.5);
  });
});

describe('aiOffCall', () => {
  it('airs it out when trailing in the 4th and bleeds clock when leading', () => {
    expect(aiOffCall(createRng(1), -3, 4)).toBe('AIR');
    expect(aiOffCall(createRng(1), 3, 4)).toBe('BLEED');
  });
});
