import type { CardColors } from '../db/schema';
import type { Decision, DriveLog, GameResult, Pending, Slot, Team } from '../engine/types';

export type Mode = 'champions' | 'shuffle';
export type RunStatus = 'active' | 'won' | 'lost' | 'abandoned';

export interface Opponent {
  kind: 'champion' | 'player' | 'bot';
  /** Champion id, saved team id, or "bot". */
  id: string;
  name: string;
  subtitle: string;
  teamRating: number;
  colors: CardColors;
  team: Team;
}

export interface RunGameSummary {
  number: number;
  opponent: string;
  you: number;
  them: number;
  won: boolean;
}

export interface RunView {
  id: string;
  mode: Mode;
  status: RunStatus;
  wins: number;
  pointDiff: number;
  /** Games needed to win a champions run; null for Shuffle. */
  length: number | null;
  dynasty: boolean;
  activeGameId: string | null;
  games: RunGameSummary[];
}

export interface GameView {
  id: string;
  runId: string;
  mode: Mode;
  number: number;
  status: 'active' | 'done';
  opponent: Pick<Opponent, 'kind' | 'name' | 'subtitle' | 'teamRating' | 'colors'>;
  youColors: CardColors;
  names: { human: Record<Slot, string>; opponent: Record<Slot, string> };
  powerName: string;
  state: { quarter: number; elapsed: number; score: { human: number; opponent: number }; overtime: boolean };
  /** Number of decisions applied so far; send it back with the next decision. */
  promptIndex: number;
  pending: Pending | null;
  drives: readonly DriveLog[];
  result: Pick<GameResult, 'winner' | 'score' | 'overtime'> | null;
  run: { wins: number; status: RunStatus };
}

export type { Decision };
