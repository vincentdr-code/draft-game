import type { DriveLog } from '../engine/types';
import type { Mode, RunStatus } from '../play/types';

/** "M. Faulk", 2000 -> "FAULK '00". */
export function shortName(name: string, season: number): string {
  const last = name.trim().split(/[\s.]+/).filter(Boolean).at(-1) ?? name;
  return `${last.toUpperCase()} '${String(season).slice(-2)}`;
}

/** The slot credited with the most touchdowns: QB for AIR, RB for FEED and BLEED. Ties and no touchdowns go to the QB. */
export function bestPerformer(drives: readonly DriveLog[]): 'QB' | 'RB' {
  let qb = 0;
  let rb = 0;
  for (const d of drives) {
    if (d.offense !== 'human' || d.outcome !== 'TD') continue;
    if (d.call === 'AIR') qb++;
    else rb++;
  }
  return rb > qb ? 'RB' : 'QB';
}

const VERB = { QB: 'AIRS IT OUT', RB: 'RUNS WILD' } as const;

export function headline(r: {
  star: string;
  slot: 'QB' | 'RB';
  mode: Mode;
  status: Exclude<RunStatus, 'active'>;
  wins: number;
  losses: number;
}): string {
  const record = `${r.wins}-${r.losses}`;
  const ending =
    r.status === 'won'
      ? `AS DYNASTY GOES ${record}`
      : r.status === 'abandoned'
        ? `BEFORE CALLING IT AT ${record}`
        : `BUT ${r.mode === 'champions' ? 'TITLE RUN' : 'STREAK'} ENDS AT ${record}`;
  return `${r.star} ${VERB[r.slot]} ${ending}`;
}

/** Points per period for each side: quarters 1-4, plus overtime (quarter 5) when played. */
export function boxScore(drives: readonly DriveLog[], overtime: boolean): { human: number[]; opponent: number[] } {
  const periods = overtime ? 5 : 4;
  const human = Array<number>(periods).fill(0);
  const opponent = Array<number>(periods).fill(0);
  for (const d of drives) {
    const i = Math.min(d.quarter, periods) - 1;
    (d.offense === 'human' ? human : opponent)[i] += d.points;
  }
  return { human, opponent };
}

export function shareText(headlineText: string, url: string): string {
  return `PLAYDYNASTY: ${headlineText} ${url}`;
}
