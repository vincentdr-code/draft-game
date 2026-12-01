import { describe, expect, it } from 'vitest';
import type { DriveLog } from '../../engine/types';
import { bestPerformer, boxScore, headline, shareText, shortName } from '../text';

const drive = (over: Partial<DriveLog>): DriveLog => ({
  possession: 1,
  offense: 'human',
  quarter: 1,
  clockStart: 0,
  duration: 300,
  call: 'AIR',
  defCall: 'BASE',
  powerUsed: null,
  clutch: null,
  outcome: 'TD',
  points: 7,
  ...over,
});

describe('shortName', () => {
  it('uses the last name and a two-digit season', () => {
    expect(shortName('M. Faulk', 2000)).toBe("FAULK '00");
    expect(shortName('Tom Brady', 2007)).toBe("BRADY '07");
  });
});

describe('bestPerformer', () => {
  it('credits the RB for FEED and BLEED touchdowns', () => {
    const drives = [drive({ call: 'FEED' }), drive({ call: 'BLEED' }), drive({ call: 'AIR' })];
    expect(bestPerformer(drives)).toBe('RB');
  });

  it('ignores the opponent, non-touchdowns, and breaks ties toward the QB', () => {
    const drives = [
      drive({ call: 'AIR' }),
      drive({ call: 'FEED' }),
      drive({ call: 'FEED', offense: 'opponent' }),
      drive({ call: 'FEED', outcome: 'FG', points: 3 }),
    ];
    expect(bestPerformer(drives)).toBe('QB');
  });

  it('defaults to the QB with no touchdowns', () => {
    expect(bestPerformer([])).toBe('QB');
  });
});

describe('headline', () => {
  it('celebrates a dynasty', () => {
    expect(headline({ star: "FAULK '00", slot: 'RB', mode: 'champions', status: 'won', wins: 8, losses: 0 })).toBe(
      "FAULK '00 RUNS WILD AS DYNASTY GOES 8-0",
    );
  });

  it('ends a lost Gauntlet run', () => {
    expect(headline({ star: "BRADY '07", slot: 'QB', mode: 'champions', status: 'lost', wins: 3, losses: 1 })).toBe(
      "BRADY '07 AIRS IT OUT BUT TITLE RUN ENDS AT 3-1",
    );
  });

  it('ends a Shuffle streak and a quit run', () => {
    expect(headline({ star: "BRADY '07", slot: 'QB', mode: 'shuffle', status: 'lost', wins: 5, losses: 1 })).toBe(
      "BRADY '07 AIRS IT OUT BUT STREAK ENDS AT 5-1",
    );
    expect(headline({ star: "FAULK '00", slot: 'RB', mode: 'shuffle', status: 'abandoned', wins: 2, losses: 0 })).toBe(
      "FAULK '00 RUNS WILD BEFORE CALLING IT AT 2-0",
    );
  });
});

describe('boxScore', () => {
  it('adds points per quarter for each side', () => {
    const drives = [
      drive({ quarter: 1, points: 7 }),
      drive({ quarter: 1, offense: 'opponent', points: 3, outcome: 'FG' }),
      drive({ quarter: 4, points: 7 }),
    ];
    expect(boxScore(drives, false)).toEqual({ human: [7, 0, 0, 7], opponent: [3, 0, 0, 0] });
  });

  it('adds an overtime column when the game went to overtime', () => {
    expect(boxScore([drive({ quarter: 5, points: 3, outcome: 'FG' })], true)).toEqual({
      human: [0, 0, 0, 0, 3],
      opponent: [0, 0, 0, 0, 0],
    });
  });
});

describe('shareText', () => {
  it('is the headline, the record and the link', () => {
    expect(shareText("FAULK '00 RUNS WILD AS DYNASTY GOES 8-0", 'https://playdynasty.example/r/abc')).toBe(
      "PLAYDYNASTY: FAULK '00 RUNS WILD AS DYNASTY GOES 8-0 https://playdynasty.example/r/abc",
    );
  });
});
