import type { GameResult } from '../engine/types';
import { GAUNTLET_LENGTH } from './schedule';
import type { Mode, RunStatus } from './types';

export function nextRunState(
  run: { mode: Mode; wins: number; pointDiff: number },
  result: Pick<GameResult, 'winner' | 'score'>,
): { wins: number; pointDiff: number; status: RunStatus } {
  const won = result.winner === 'human';
  const wins = run.wins + (won ? 1 : 0);
  const pointDiff = run.pointDiff + result.score.human - result.score.opponent;
  if (!won) return { wins, pointDiff, status: 'lost' };
  return { wins, pointDiff, status: run.mode === 'champions' && wins >= GAUNTLET_LENGTH ? 'won' : 'active' };
}

/** Point differential charged for abandoning a game: at least a 21-point loss, so quitting never beats playing a hard game, more if already further behind. */
export function forfeitMargin(score: { human: number; opponent: number }): number {
  return Math.min(score.human - score.opponent, -21);
}
