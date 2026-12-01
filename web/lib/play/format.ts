import type { ClutchOption, DefCall, OffCall } from '../engine/types';

export function clockLabel(quarter: number, elapsed: number, overtime: boolean): string {
  if (overtime) return 'OT';
  const left = Math.max(0, quarter * 900 - elapsed);
  return `Q${quarter} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

export function callLabel(call: OffCall | DefCall, rbName: string): { title: string; hint: string } {
  switch (call) {
    case 'FEED':
      return { title: `FEED ${rbName.toUpperCase()}`, hint: 'STEADY, FEWER TURNOVERS' };
    case 'AIR':
      return { title: 'AIR IT OUT', hint: 'MORE TDS, MORE PICKS' };
    case 'BLEED':
      return { title: 'BLEED CLOCK', hint: 'USES TIME, LOWER RISK' };
    case 'BLITZ':
      return { title: 'BLITZ', hint: 'TAKEAWAYS, BUT BIG PLAYS' };
    case 'COVER':
      return { title: 'COVER', hint: 'FEWER BIG PLAYS' };
    case 'BASE':
      return { title: 'BASE', hint: 'BALANCED' };
  }
}

export function clutchLabel(option: ClutchOption, side: 'offense' | 'defense'): { title: string; hint: string } {
  if (side === 'offense') {
    return option === 'AGGRESSIVE'
      ? { title: 'GO FOR THE END ZONE', hint: 'GREEN TD - MISS TURNOVER' }
      : { title: 'TAKE THE POINTS', hint: 'GREEN OR YELLOW FG' };
  }
  return option === 'AGGRESSIVE'
    ? { title: 'GO FOR THE BALL', hint: 'GREEN TAKEAWAY - ELSE TD' }
    : { title: 'PLAY IT SAFE', hint: 'GREEN STOP - YELLOW FG' };
}
