import type { Mode } from '@/lib/play/types';

export type RunEnding = 'loss' | 'dynasty' | 'quit';

export interface EndedRun {
  mode: Mode;
  wins: number;
  ended: RunEnding;
}

/** The intent and tags sent with an answer (spec: "What each answer is tagged with"). */
export function npsRequest(run: EndedRun) {
  return {
    intent: `${run.mode}_run_end`,
    meta: { mode: run.mode, wins: run.wins, ended: run.ended },
  };
}

type Host = { BeaconNPS?: BeaconNPSApi } | undefined;

/** Asks the NPS question if the widget is loaded. Never throws: a survey must not break the game. */
export function askAfterRun(run: EndedRun, host: Host = typeof window === 'undefined' ? undefined : window): void {
  try {
    host?.BeaconNPS?.show(npsRequest(run));
  } catch {
    // The widget failed; the game carries on.
  }
}
