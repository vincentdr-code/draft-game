import { describe, expect, it } from 'vitest';
import { SLOTS, type DriveLog, type Slot } from '../../engine/types';
import { callLabel, clockLabel, clutchLabel } from '../format';
import { drivePlays } from '../plays';

const names = {
  human: Object.fromEntries(SLOTS.map((s) => [s, `H-${s}`])) as Record<Slot, string>,
  opponent: Object.fromEntries(SLOTS.map((s) => [s, `O-${s}`])) as Record<Slot, string>,
};
const drive = (over: Partial<DriveLog> = {}): DriveLog => ({
  possession: 3, offense: 'human', quarter: 2, clockStart: 1000, duration: 120, call: 'AIR', defCall: 'BASE',
  powerUsed: null, clutch: null, outcome: 'TD', points: 7, ...over,
});

describe('drivePlays', () => {
  it('makes 3 to 6 plays moving downfield, ending in the outcome', () => {
    for (let possession = 0; possession < 40; possession++) {
      for (const outcome of ['TD', 'FG', 'PUNT', 'TURNOVER'] as const) {
        const plays = drivePlays(drive({ possession, outcome }), names);
        expect(plays.length).toBeGreaterThanOrEqual(3);
        expect(plays.length).toBeLessThanOrEqual(6);
        const yards = plays.map((p) => p.yard);
        expect(yards).toEqual([...yards].sort((a, b) => a - b));
        for (const y of yards) expect(y >= 0 && y <= 100).toBe(true);
        if (outcome === 'TD') expect(yards.at(-1)).toBe(100);
        else expect(yards.at(-1)).toBeLessThan(100);
      }
    }
  });
  it('uses the offense team names', () => {
    const mine = drivePlays(drive(), names).map((p) => p.text).join(' ');
    expect(mine).toContain('H-QB');
    expect(mine).not.toContain('O-QB');
    const theirs = drivePlays(drive({ offense: 'opponent' }), names).map((p) => p.text).join(' ');
    expect(theirs).toContain('O-QB');
  });
  it('is the same every time', () => {
    expect(drivePlays(drive(), names)).toEqual(drivePlays(drive(), names));
  });
  it('names the ending', () => {
    expect(drivePlays(drive(), names).at(-1)!.text).toContain('TOUCHDOWN');
    expect(drivePlays(drive({ outcome: 'FG' }), names).at(-1)!.text).toContain('FIELD GOAL');
    expect(drivePlays(drive({ outcome: 'PUNT' }), names).at(-1)!.text).toContain('PUNT');
    expect(drivePlays(drive({ outcome: 'TURNOVER', call: 'AIR' }), names).at(-1)!.text).toContain('INTERCEPTED');
    expect(drivePlays(drive({ outcome: 'TURNOVER', call: 'FEED' }), names).at(-1)!.text).toContain('FUMBLE');
  });
});

describe('format', () => {
  it('shows quarter and time left', () => {
    expect(clockLabel(1, 0, false)).toBe('Q1 15:00');
    expect(clockLabel(4, 3591, false)).toBe('Q4 0:09');
    expect(clockLabel(5, 3600, true)).toBe('OT');
  });
  it('labels calls and clutch options', () => {
    expect(callLabel('FEED', 'M. Faulk')).toEqual({ title: 'FEED M. FAULK', hint: 'STEADY, FEWER TURNOVERS' });
    expect(callLabel('BLITZ', 'x').title).toBe('BLITZ');
    expect(clutchLabel('AGGRESSIVE', 'offense').title).toBe('GO FOR THE END ZONE');
    expect(clutchLabel('CONSERVATIVE', 'defense').title).toBe('PLAY IT SAFE');
  });
});
