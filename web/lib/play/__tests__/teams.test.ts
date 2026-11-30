import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { champions } from '../../db/schema';
import { seededTestDb } from '../../db/testing';
import { Game } from '../../engine/game';
import { championOpponent, loadTeam } from '../teams';

describe('teams', () => {
  it('builds a playable engine team and champion opponent', async () => {
    const db = await seededTestDb();
    const [champ] = await db.select().from(champions).where(eq(champions.season, 2000));
    const loaded = await loadTeam(db, 'me', champ.cards);
    expect(loaded.team.cards.COACH.scheme).toBeTruthy();
    expect(loaded.colors.primary).toMatch(/^#/);
    const opp = await championOpponent(db, champ.id);
    expect(opp.name).toBe(champ.name.toUpperCase());
    expect(opp.subtitle).toBe(champ.title);
    expect(() => new Game({ human: loaded.team, opponent: opp.team }, 1)).not.toThrow();
  });
  it('fails loudly for a missing card', async () => {
    const db = await seededTestDb();
    const [champ] = await db.select().from(champions).limit(1);
    await expect(loadTeam(db, 'x', { ...champ.cards, QB: 'QB-1900-NOPE' })).rejects.toThrow(/NOPE/);
  });
});
