import type { DriveModifiers } from './drive';
import type { Scheme } from './types';

/** Which side of the ball the coach's power can be used on. */
export const POWER_SIDE: Record<Scheme, 'offense' | 'defense'> = {
  AIR_RAID: 'offense', // Hail Mary
  GROUND_POUND: 'defense', // Lockdown
  BALANCED: 'offense', // Timeout
  DEFENSIVE: 'defense', // Takeaway
};

/** Player-facing name of each scheme's coach power. */
export const POWER_NAMES: Readonly<Record<Scheme, string>> = Object.freeze({
  AIR_RAID: 'Hail Mary',
  GROUND_POUND: 'Lockdown',
  BALANCED: 'Timeout',
  DEFENSIVE: 'Takeaway',
});

export function powerEffect(scheme: Scheme): { mods: DriveModifiers; meterBonus: number } {
  switch (scheme) {
    case 'AIR_RAID':
      return { mods: { tdMult: 1.6 }, meterBonus: 0.05 };
    case 'GROUND_POUND':
      return { mods: { capAtFieldGoal: true }, meterBonus: 0 };
    case 'BALANCED':
      return { mods: { clockMult: 0.5 }, meterBonus: 0 };
    case 'DEFENSIVE':
      return { mods: { turnoverMult: 2.5 }, meterBonus: 0 };
  }
}
