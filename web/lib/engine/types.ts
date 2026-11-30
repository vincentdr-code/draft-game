import type { Needle } from './needle';

export const SLOTS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DST', 'COACH'] as const;
export type Slot = (typeof SLOTS)[number];

export const SCHEMES = ['AIR_RAID', 'GROUND_POUND', 'BALANCED', 'DEFENSIVE'] as const;
export type Scheme = (typeof SCHEMES)[number];

export interface EngineCard {
  id: string;
  slot: Slot;
  /** Display name, e.g. "T. Brady" or "Baltimore '00 D/ST". */
  name: string;
  /** 40 to 99. */
  rating: number;
  /** Only on COACH cards. */
  scheme?: Scheme;
}

export interface Team {
  id: string;
  cards: Record<Slot, EngineCard>;
}

export type Side = 'human' | 'opponent';
export type OffCall = 'FEED' | 'AIR' | 'BLEED';
export type DefCall = 'BLITZ' | 'COVER' | 'BASE';
export type PlayableOutcome = 'TD' | 'FG' | 'PUNT' | 'TURNOVER';
export type ClutchOption = 'AGGRESSIVE' | 'CONSERVATIVE';
export type MeterGrade = 'GREEN' | 'YELLOW' | 'MISS';

/** Half-widths around a center, all on a 0..1 meter. */
export interface MeterZone {
  center: number;
  green: number;
  yellow: number;
}

/** Decisions are submitted as an ordered list; the i-th decision answers the i-th pending prompt, so its position identifies the possession or clutch moment it belongs to. */
export type Decision =
  | { kind: 'call'; call: OffCall | DefCall; power: boolean }
  | { kind: 'clutch'; option: ClutchOption; tapMs: number | null };

export type Pending =
  | {
      kind: 'call';
      possession: number;
      offense: Side;
      options: readonly (OffCall | DefCall)[];
      powerAvailable: boolean;
    }
  | {
      kind: 'clutch';
      possession: number;
      offense: Side;
      options: readonly ClutchOption[];
      zones: Record<ClutchOption, MeterZone>;
      needle: Needle;
    };

export interface DriveLog {
  possession: number;
  offense: Side;
  quarter: number;
  /** seconds of game clock elapsed (0..3600) */
  clockStart: number;
  /** seconds of game clock this drive used */
  duration: number;
  call: OffCall;
  defCall: DefCall;
  powerUsed: Side | null;
  clutch: { option: ClutchOption; grade: MeterGrade; meter: number | null } | null;
  outcome: PlayableOutcome;
  points: number;
}

export interface GameResult {
  score: Record<Side, number>;
  winner: Side;
  overtime: boolean;
  drives: DriveLog[];
}

export class GameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameError';
  }
}
