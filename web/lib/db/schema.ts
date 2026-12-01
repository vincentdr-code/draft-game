import { sql } from 'drizzle-orm';
import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { Decision, GameResult, Slot, Team } from '../engine/types';
import type { DealtOption, DraftPick } from '../draft/types';
import type { Mode, Opponent, RunStatus } from '../play/types';

export interface CardColors {
  primary: string;
  secondary: string;
  accent: string;
}

export const cards = pgTable(
  'cards',
  {
    id: text('id').primaryKey(),
    slot: text('slot').$type<Slot>().notNull(),
    name: text('name').notNull(),
    fullName: text('full_name').notNull(),
    season: integer('season').notNull(),
    team: text('team').notNull(),
    cityLabel: text('city_label').notNull(),
    rating: integer('rating').notNull(),
    tier: text('tier').$type<'S' | 'A' | 'B' | 'C'>().notNull(),
    basePrice: integer('base_price').notNull(),
    statLine: text('stat_line').notNull(),
    colors: jsonb('colors').$type<CardColors>().notNull(),
    draftable: boolean('draftable').notNull(),
    scheme: text('scheme'),
  },
  (t) => [index('cards_pool_idx').on(t.slot, t.draftable, t.tier)],
);

export const champions = pgTable('champions', {
  id: text('id').primaryKey(),
  season: integer('season').notNull(),
  team: text('team').notNull(),
  cityLabel: text('city_label').notNull(),
  name: text('name').notNull(),
  title: text('title').notNull(),
  cards: jsonb('cards').$type<Record<Slot, string>>().notNull(),
  teamRating: real('team_rating').notNull(),
});

export const players = pgTable('players', {
  id: uuid('id').primaryKey(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const marketPrices = pgTable(
  'market_prices',
  {
    cardId: text('card_id').notNull().references(() => cards.id),
    week: text('week').notNull(),
    price: integer('price').notNull(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.week] })],
);

export const cardStats = pgTable(
  'card_stats',
  {
    cardId: text('card_id').notNull().references(() => cards.id),
    week: text('week').notNull(),
    offers: integer('offers').notNull().default(0),
    picks: integer('picks').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.week] })],
);

export const drafts = pgTable(
  'drafts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: uuid('player_id').notNull().references(() => players.id),
    week: text('week').notNull(),
    seed: integer('seed').notNull(),
    slotOrder: jsonb('slot_order').$type<Slot[]>().notNull(),
    round: integer('round').notNull().default(0),
    capLeft: integer('cap_left').notNull(),
    budget: integer('budget').notNull(),
    minPrices: jsonb('min_prices').$type<Record<Slot, number>>().notNull(),
    rerollUsed: boolean('reroll_used').notNull().default(false),
    options: jsonb('options').$type<DealtOption[]>().notNull(),
    picks: jsonb('picks').$type<DraftPick[]>().notNull(),
    status: text('status').$type<'active' | 'complete'>().notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    index('drafts_player_status_idx').on(t.playerId, t.status),
    uniqueIndex('drafts_one_active_per_player').on(t.playerId).where(sql`status = 'active'`),
  ],
);

export const teams = pgTable('teams', {
  id: uuid('id').primaryKey().defaultRandom(),
  playerId: uuid('player_id').notNull().references(() => players.id),
  draftId: uuid('draft_id').notNull().unique().references(() => drafts.id),
  cards: jsonb('cards').$type<Record<Slot, string>>().notNull(),
  prices: jsonb('prices').$type<Record<Slot, number>>().notNull(),
  teamRating: real('team_rating').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const runs = pgTable(
  'runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    playerId: uuid('player_id').notNull().references(() => players.id),
    teamId: uuid('team_id').notNull().references(() => teams.id),
    mode: text('mode').$type<Mode>().notNull(),
    seed: integer('seed').notNull(),
    /** Champion ids in play order; empty for Shuffle. */
    schedule: jsonb('schedule').$type<string[]>().notNull(),
    wins: integer('wins').notNull().default(0),
    pointDiff: integer('point_diff').notNull().default(0),
    status: text('status').$type<RunStatus>().notNull().default('active'),
    /** Market week in which the run ended (for the weekly leaderboard). */
    week: text('week'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('runs_one_active_per_player').on(t.playerId).where(sql`status = 'active'`),
    index('runs_leaderboard_idx').on(t.mode, t.week),
    index('runs_team_idx').on(t.teamId),
  ],
);

export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id').notNull().references(() => runs.id),
    number: integer('number').notNull(),
    opponent: jsonb('opponent').$type<Opponent>().notNull(),
    /** Snapshot, so rebuilding the card catalog never changes how a stored game replays. */
    human: jsonb('human').$type<Team>().notNull(),
    /** 64 hex characters (a ChaCha20 key). Server only. Never include it in any response. */
    seed: text('seed').notNull(),
    /** ENGINE_VERSION when the game was created; a different version cannot replay it. */
    engineVersion: integer('engine_version').notNull(),
    decisions: jsonb('decisions').$type<Decision[]>().notNull(),
    status: text('status').$type<'active' | 'done'>().notNull().default('active'),
    result: jsonb('result').$type<GameResult>(),
    promptAt: timestamp('prompt_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('games_run_number').on(t.runId, t.number)],
);

/** Fixed one-hour windows of request counts. `key` is "<action>:ip:<hash>" or "<action>:p:<player id>". */
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    window: bigint('window', { mode: 'number' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.window] })],
);
