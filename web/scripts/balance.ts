import { autoPlay, type Policy, randomPolicy } from '../lib/engine/autoplay';
import type { Scheme, Team } from '../lib/engine/types';
import { SLOTS } from '../lib/engine/types';

function team(id: string, rating: number, scheme: Scheme = 'BALANCED'): Team {
  const cards = Object.fromEntries(
    SLOTS.map((slot) => [slot, { id: `${id}-${slot}`, slot, name: `${id} ${slot}`, rating, ...(slot === 'COACH' ? { scheme } : {}) }]),
  ) as Team['cards'];
  return { id, cards };
}

const decent: Policy = (p, d) => {
  if (p.kind === 'call') return randomPolicy(p, d);
  const option = d.pick(p.options);
  const meter = Math.min(1, Math.max(0, p.zones[option].center + (d.next() - 0.5) * 0.4));
  return { kind: 'clutch', option, meter, tapMs: 300 };
};

function rate(h: Team, o: Team, policy: Policy = decent, games = 2000) {
  let wins = 0;
  let points = 0;
  for (let seed = 0; seed < games; seed++) {
    const { result } = autoPlay(h, o, seed, policy);
    if (result.winner === 'human') wins++;
    points += result.score.human;
  }
  return { win: (wins / games).toFixed(3), ppg: (points / games).toFixed(1) };
}

console.log('Rating gap (human vs 70):');
for (const r of [70, 75, 80, 85, 90, 95]) console.log(`  ${r} vs 70`, rate(team('H', r), team('O', 70)));

console.log('Meter skill, equal teams (random taps vs decent taps):');
console.log('  random', rate(team('H', 75), team('O', 75), randomPolicy));
console.log('  decent', rate(team('H', 75), team('O', 75), decent));

const always =
  (call: 'FEED' | 'AIR' | 'BLEED'): Policy =>
  (p, d) =>
    p.kind === 'call' && p.offense === 'human' ? { kind: 'call', call, power: false } : decent(p, d);

console.log('Offense strategy, equal teams (no strategy should be over 0.80):');
for (const call of ['FEED', 'AIR', 'BLEED'] as const) console.log(`  always ${call}`, rate(team('H', 75), team('O', 75), always(call)));

console.log('Schemes vs BALANCED, equal ratings:');
for (const s of ['AIR_RAID', 'GROUND_POUND', 'DEFENSIVE'] as Scheme[]) console.log(`  ${s}`, rate(team('H', 75, s), team('O', 75)));
