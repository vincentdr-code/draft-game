import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { Slot } from '../engine/types';
import type { DealtOption, DraftPick } from '../draft/types';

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
