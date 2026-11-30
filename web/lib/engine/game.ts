import { aiDefCall, aiOffCall, aiUsesPower } from './ai';
import { DEF_CALLS, OFF_CALLS } from './calls';
import {
  BIG_MOMENT_CHANCE,
  CLUTCH_OPTIONS,
  CLUTCH_OUTCOMES,
  MAX_CLUTCH,
  MIN_TAP_MS,
  gradeMeter,
  isLateAndClose,
  makeZones,
} from './clutch';
import { CLUTCH_LIMIT_MS, FAST_PERIOD_MS, SLOW_PERIOD_MS, needlePosition } from './needle';
import { resolveDrive, type DriveModifiers } from './drive';
import { POWER_SIDE, powerEffect } from './powers';
import { createChaChaRng } from './chacha';
import { createRng, type Rng } from './rng';
import { edge } from './strength';
import {
  GameError,
  type ClutchOption,
  type DefCall,
  type Decision,
  type DriveLog,
  type GameResult,
  type MeterGrade,
  type OffCall,
  type Pending,
  type PlayableOutcome,
  type Scheme,
  type Side,
  type Team,
} from './types';
import { assertValidTeam } from './validate';

export const HALF_SECONDS = 1800;
export const GAME_SECONDS = 3600;
/** A half with less than this left ends without another possession. */
export const END_HALF_THRESHOLD = 30;
export const MAX_OT_POSSESSIONS = 12;

const POINTS: Record<PlayableOutcome, number> = { TD: 7, FG: 3, PUNT: 0, TURNOVER: 0 };
const other = (s: Side): Side => (s === 'human' ? 'opponent' : 'human');

export interface GameState {
  elapsed: number;
  quarter: number;
  score: Record<Side, number>;
  possession: number;
  offense: Side;
  clutchUsed: number;
  powerUsed: Record<Side, boolean>;
  overtime: boolean;
  done: boolean;
}

interface CurrentDrive {
  call: OffCall;
  defCall: DefCall;
  powerUser: Side | null;
}

/**
 * One game between the human's team and an opponent team.
 * Loop: read pending(), answer it with apply(), until pending() is null, then read result().
 * Every rng draw happens in a fixed order for a given seed and decision list, so games replay exactly.
 */
export class Game {
  private readonly rng: Rng;
  private readonly st: GameState;
  private readonly drives: DriveLog[] = [];
  private pendingDecision: Pending | null = null;
  private current: CurrentDrive | null = null;
  private readonly secondHalfReceiver: Side;
  private secondHalfStarted = false;
  private otPossessions = 0;
  private tiebreakWinner: Side | null = null;

  private readonly teams: Record<Side, Team>;

  /** A number seeds the simulation RNG (Mulberry32); a 64-character hex string keys the secure ChaCha20 stream. */
  constructor(teams: Record<Side, Team>, seed: number | string) {
    if (typeof seed === 'string') {
      if (!/^[0-9a-f]{64}$/i.test(seed)) throw new GameError('seed string must be 64 hex characters');
    } else if (!Number.isInteger(seed) || seed < 0 || seed > 2 ** 32 - 1) {
      throw new GameError(`seed ${seed} must be an integer in [0, 2**32 - 1]`);
    }
    assertValidTeam(teams.human);
    assertValidTeam(teams.opponent);
    // Own copy, so a caller editing a team mid-game cannot make live play differ from replay.
    this.teams = structuredClone(teams);
    this.rng = typeof seed === 'string' ? createChaChaRng(seed) : createRng(seed);
    const firstReceiver: Side = this.rng.chance(0.5) ? 'human' : 'opponent';
    this.secondHalfReceiver = other(firstReceiver);
    this.st = {
      elapsed: 0,
      quarter: 1,
      score: { human: 0, opponent: 0 },
      possession: 0,
      offense: firstReceiver,
      clutchUsed: 0,
      powerUsed: { human: false, opponent: false },
      overtime: false,
      done: false,
    };
    this.startPossession();
  }

  pending(): Pending | null {
    return this.pendingDecision ? structuredClone(this.pendingDecision) : null;
  }

  state(): Readonly<GameState> {
    return structuredClone(this.st);
  }

  log(): readonly DriveLog[] {
    return structuredClone(this.drives);
  }

  result(): GameResult | null {
    if (!this.st.done) return null;
    const { human, opponent } = this.st.score;
    const winner: Side = human > opponent ? 'human' : opponent > human ? 'opponent' : this.tiebreakWinner!;
    return { score: { ...this.st.score }, winner, overtime: this.st.overtime, drives: structuredClone(this.drives) };
  }

  apply(d: Decision): void {
    const p = this.pendingDecision;
    if (!p) throw new GameError('The game is over');
    if (typeof d !== 'object' || d === null) throw new GameError('Decision must be an object');

    if (p.kind === 'call') {
      if (d.kind !== 'call') throw new GameError('Expected a call decision');
      if (typeof d.power !== 'boolean') throw new GameError('power must be a boolean');
      if (typeof d.call !== 'string' || !p.options.includes(d.call)) throw new GameError(`Call ${String(d.call)} is not on offer`);
      if (d.power && !p.powerAvailable) throw new GameError('Coach power is not available');
      this.startDrive(p.offense, d.call, d.power);
      return;
    }

    if (d.kind !== 'clutch') throw new GameError('Expected a clutch decision');
    if (typeof d.option !== 'string' || !p.options.includes(d.option)) throw new GameError(`Option ${String(d.option)} is not on offer`);
    if (
      d.tapMs !== null &&
      !(typeof d.tapMs === 'number' && Number.isFinite(d.tapMs) && d.tapMs >= MIN_TAP_MS && d.tapMs <= CLUTCH_LIMIT_MS)
    ) {
      throw new GameError(`tapMs must be null or between ${MIN_TAP_MS} and ${CLUTCH_LIMIT_MS}`);
    }
    const meter = d.tapMs === null ? null : needlePosition(p.needle, d.tapMs);
    this.finishDrive({ option: d.option, grade: gradeMeter(p.zones[d.option], meter), meter });
  }

  private scheme(side: Side): Scheme | undefined {
    return this.teams[side].cards.COACH.scheme;
  }

  private powerAvailable(side: Side): boolean {
    if (this.st.powerUsed[side]) return false;
    const scheme = this.scheme(side);
    if (!scheme) return false;
    const onOffense = this.st.offense === side;
    return POWER_SIDE[scheme] === 'offense' ? onOffense : !onOffense;
  }

  private halfEnd(): number {
    return this.st.elapsed < HALF_SECONDS ? HALF_SECONDS : GAME_SECONDS;
  }

  private startPossession(): void {
    const offense = this.st.offense;
    this.pendingDecision = {
      kind: 'call',
      possession: this.st.possession,
      offense,
      options: offense === 'human' ? OFF_CALLS : DEF_CALLS,
      powerAvailable: this.powerAvailable('human'),
    };
  }

  private startDrive(offense: Side, humanCall: OffCall | DefCall, humanPower: boolean): void {
    const quarter = this.st.quarter;
    const aiLead = this.st.score.opponent - this.st.score.human;
    const call: OffCall = offense === 'human' ? (humanCall as OffCall) : aiOffCall(this.rng, aiLead, quarter);
    const defCall: DefCall = offense === 'human' ? aiDefCall(this.rng) : (humanCall as DefCall);

    let powerUser: Side | null = null;
    if (humanPower) powerUser = 'human';
    else if (this.powerAvailable('opponent') && aiUsesPower(this.rng, quarter)) powerUser = 'opponent';
    if (powerUser) this.st.powerUsed[powerUser] = true;

    this.current = { call, defCall, powerUser };

    if (this.shouldTriggerClutch()) {
      this.st.clutchUsed++;
      const meterBonus = powerUser === 'human' ? powerEffect(this.scheme('human')!).meterBonus : 0;
      const zones = makeZones(this.rng, this.teams.human, offense === 'human' ? 'offense' : 'defense', meterBonus);
      const diff = this.st.score.human - this.st.score.opponent;
      const pressured = isLateAndClose(this.st.elapsed, this.st.quarter, diff);
      this.pendingDecision = {
        kind: 'clutch',
        possession: this.st.possession,
        offense,
        options: CLUTCH_OPTIONS,
        zones,
        needle: { periodMs: pressured ? FAST_PERIOD_MS : SLOW_PERIOD_MS, phase: Math.floor(this.rng.next() * 1000) / 1000 },
      };
      return;
    }
    this.finishDrive(null);
  }

  private shouldTriggerClutch(): boolean {
    if (this.st.clutchUsed >= MAX_CLUTCH) return false;
    const diff = this.st.score.human - this.st.score.opponent;
    if (isLateAndClose(this.st.elapsed, this.st.quarter, diff)) return true;
    return this.st.quarter >= 2 && this.rng.chance(BIG_MOMENT_CHANCE);
  }

  private finishDrive(clutch: { option: ClutchOption; grade: MeterGrade; meter: number | null } | null): void {
    const cur = this.current!;
    const offense = this.st.offense;
    const defense = other(offense);
    const mods: DriveModifiers = cur.powerUser ? powerEffect(this.scheme(cur.powerUser)!).mods : {};

    // Always roll, even after a clutch moment, so the rng sequence stays the same shape.
    const rolled = resolveDrive(this.rng, edge(this.teams[offense], this.teams[defense]), cur.call, cur.defCall, mods);
    let outcome = rolled.outcome;
    if (clutch) {
      outcome = CLUTCH_OUTCOMES[offense === 'human' ? 'offense' : 'defense'][clutch.option][clutch.grade];
      if (mods.capAtFieldGoal && outcome === 'TD') outcome = 'FG';
    }

    const clockStart = this.st.elapsed;
    const duration = this.st.overtime ? 0 : Math.min(rolled.duration, this.halfEnd() - clockStart);
    const points = POINTS[outcome];
    this.st.score[offense] += points;
    this.drives.push({
      possession: this.st.possession,
      offense,
      quarter: this.st.quarter,
      clockStart,
      duration,
      call: cur.call,
      defCall: cur.defCall,
      powerUsed: cur.powerUser,
      clutch,
      outcome,
      points,
    });
    this.st.elapsed += duration;
    this.current = null;
    this.nextPossession(offense);
  }

  private nextPossession(prevOffense: Side): void {
    this.st.possession++;

    if (this.st.overtime) {
      this.otPossessions++;
      const tied = this.st.score.human === this.st.score.opponent;
      if (this.otPossessions >= 2 && !tied) return this.endGame();
      if (this.otPossessions >= MAX_OT_POSSESSIONS) {
        this.tiebreakWinner = this.rng.chance(0.5) ? 'human' : 'opponent';
        return this.endGame();
      }
      this.st.offense = other(prevOffense);
      return this.startPossession();
    }

    if (this.halfEnd() - this.st.elapsed < END_HALF_THRESHOLD) this.st.elapsed = this.halfEnd();
    if (this.st.elapsed >= GAME_SECONDS) return this.endRegulation();

    if (this.st.elapsed >= HALF_SECONDS && !this.secondHalfStarted) {
      this.secondHalfStarted = true;
      this.st.offense = this.secondHalfReceiver;
    } else {
      this.st.offense = other(prevOffense);
    }
    this.st.quarter = Math.min(4, Math.floor(this.st.elapsed / 900) + 1);
    this.startPossession();
  }

  private endRegulation(): void {
    this.st.elapsed = GAME_SECONDS;
    if (this.st.score.human !== this.st.score.opponent) return this.endGame();
    this.st.overtime = true;
    this.st.quarter = 5;
    this.otPossessions = 0;
    this.st.offense = this.rng.chance(0.5) ? 'human' : 'opponent';
    this.startPossession();
  }

  private endGame(): void {
    this.st.done = true;
    this.pendingDecision = null;
  }
}
