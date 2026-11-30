import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { players, runs, teams } from '../db/schema';
import { validateDisplayName } from './name';

export interface MeView {
  displayName: string | null;
  team: { id: string; teamRating: number } | null;
  activeRunId: string | null;
}

export async function setDisplayName(db: Db, playerId: string, raw: unknown): Promise<MeView> {
  const displayName = validateDisplayName(raw);
  await db.update(players).set({ displayName }).where(eq(players.id, playerId));
  return getMe(db, playerId);
}

export async function getMe(db: Db, playerId: string): Promise<MeView> {
  const [player] = await db.select().from(players).where(eq(players.id, playerId));
  const [team] = await db.select().from(teams).where(eq(teams.playerId, playerId)).orderBy(desc(teams.createdAt)).limit(1);
  const [run] = await db.select().from(runs).where(and(eq(runs.playerId, playerId), eq(runs.status, 'active')));
  return {
    displayName: player?.displayName ?? null,
    team: team ? { id: team.id, teamRating: team.teamRating } : null,
    activeRunId: run?.id ?? null,
  };
}
