import { createRng } from '../engine/rng';
import type { DriveLog, Side, Slot } from '../engine/types';

export interface Play {
  /** Ball position, 0 (offense's own goal line) to 100 (touchdown). */
  yard: number;
  text: string;
}

export type TeamNames = Record<Side, Record<Slot, string>>;

const START = 25;
const END_RANGE = { TD: [100, 100], FG: [68, 85], PUNT: [32, 55], TURNOVER: [30, 70] } as const;

/** Cosmetic plays that fit a possession's result. Seeded from the drive, so they never change on reload. */
export function drivePlays(drive: DriveLog, names: TeamNames): Play[] {
  const rng = createRng((drive.possession * 7919 + drive.clockStart * 31 + drive.points) >>> 0);
  const team = names[drive.offense];
  const count = rng.int(3, 6);
  const [lo, hi] = END_RANGE[drive.outcome];
  const end = rng.int(lo, hi);
  const passShare = drive.call === 'AIR' ? 0.75 : drive.call === 'FEED' ? 0.25 : 0.35;

  const plays: Play[] = [];
  let yard = START;
  for (let i = 0; i < count - 1; i++) {
    const remaining = Math.min(99, end) - yard;
    const gain = Math.max(0, Math.round((remaining / (count - i)) * (0.6 + 0.8 * rng.next())));
    yard = Math.min(99, yard + gain);
    // The first play always involves the QB so every drive names him.
    const pass = i === 0 || rng.chance(passShare);
    const target = rng.chance(0.65) ? team.WR : team.TE;
    plays.push({ yard, text: pass ? `${team.QB} TO ${target} FOR ${gain}` : `${team.RB} RUNS FOR ${gain}` });
  }
  const scorer = drive.call === 'FEED' ? team.RB : rng.chance(0.65) ? team.WR : team.TE;
  const ending = {
    TD: `TOUCHDOWN ${scorer}!`,
    FG: 'FIELD GOAL IS GOOD',
    PUNT: 'DRIVE STALLS - PUNT',
    TURNOVER: drive.call === 'FEED' || drive.call === 'BLEED' ? `FUMBLE BY ${team.RB}!` : `${team.QB} IS INTERCEPTED!`,
  }[drive.outcome];
  plays.push({ yard: Math.max(yard, end), text: ending });
  return plays;
}
