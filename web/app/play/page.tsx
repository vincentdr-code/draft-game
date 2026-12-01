'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client/fetchJson';
import type { Mode, RunView, GameView } from '@/lib/play/types';
import type { MeView } from '@/lib/player/service';
import { GAUNTLET_LENGTH } from '@/lib/play/schedule';
import { askAfterRun } from '@/lib/nps/askNps';
import styles from './play.module.css';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export default function PlayPage() {
  const router = useRouter();
  const [me, setMe] = useState<MeView | null>(null);
  const [run, setRun] = useState<RunView | null>(null);
  const [name, setName] = useState('');
  const [lastRunId, setLastRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchJson<MeView>('/api/me')
      .then(async (m) => {
        const r = m.activeRunId ? await fetchJson<RunView>(`/api/runs/${m.activeRunId}`) : null;
        if (!alive) return;
        setMe(m);
        setName(m.displayName ?? '');
        setRun(r);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  function act(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    action()
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }

  const kickoff = (runId: string) =>
    act(async () => {
      const game = await fetchJson<GameView>(`/api/runs/${runId}/game`, json('POST'));
      router.push(`/play/game/${game.id}`);
    });

  const start = (mode: Mode) =>
    act(async () => {
      const r = await fetchJson<RunView>('/api/runs', json('POST', { teamId: me!.team!.id, mode }));
      setRun(r);
      const game = await fetchJson<GameView>(`/api/runs/${r.id}/game`, json('POST'));
      router.push(`/play/game/${game.id}`);
    });

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>PLAY</h1>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!me && !error && <p className={styles.text}>LOADING...</p>}

      {me && (
        <>
          <form
            className={styles.row}
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => setMe(await fetchJson<MeView>('/api/player', json('PUT', { displayName: name }))));
            }}
          >
            <label className={styles.text} htmlFor="name">YOUR NAME</label>
            <input id="name" className={styles.input} value={name} maxLength={16} onChange={(e) => setName(e.target.value)} />
            <button className={styles.button} type="submit" disabled={busy}>SAVE</button>
          </form>
          {me.displayName && <p className={styles.text}>PLAYING AS {me.displayName.toUpperCase()}</p>}

          {!me.team && (
            <>
              <p className={styles.text}>DRAFT A TEAM FIRST.</p>
              <div className={styles.row}><Link className={styles.button} href="/draft">DRAFT</Link></div>
            </>
          )}

          {run && run.status === 'active' ? (
            <>
              <p className={styles.text}>
                {run.mode === 'champions' ? 'CHAMPIONS GAUNTLET' : 'SHUFFLE'} - {run.wins}
                {run.length ? ` OF ${run.length}` : ''} WINS
              </p>
              <ul className={`${styles.text} ${styles.list}`}>
                {run.games.map((g) => (
                  <li key={g.number}>GAME {g.number}: {g.won ? 'WIN' : 'LOSS'} {g.you}-{g.them} VS {g.opponent}</li>
                ))}
              </ul>
              <div className={styles.row}>
                <button type="button" className={styles.button} disabled={busy} onClick={() => kickoff(run.id)}>
                  {run.activeGameId ? 'RESUME GAME' : 'NEXT GAME'}
                </button>
                <button
                  type="button"
                  className={styles.button}
                  disabled={busy}
                  onClick={() => act(async () => {
                    await fetchJson<RunView>(`/api/runs/${run.id}/abandon`, json('POST'));
                    askAfterRun({ mode: run.mode, wins: run.wins, ended: 'quit' });
                    setLastRunId(run.id);
                    setRun(null);
                  })}
                >
                  END RUN
                </button>
              </div>
            </>
          ) : (
            me.team && (
              <>
                <p className={styles.text}>YOUR LATEST TEAM: {me.team.teamRating.toFixed(1)}</p>
                <div className={styles.row}>
                  <button type="button" className={styles.button} disabled={busy} onClick={() => start('champions')}>
                    CHAMPIONS GAUNTLET<br />BEAT {GAUNTLET_LENGTH} TITLE TEAMS
                  </button>
                  <button type="button" className={styles.button} disabled={busy} onClick={() => start('shuffle')}>
                    SHUFFLE<br />PLAY OTHER TEAMS
                  </button>
                </div>
                {lastRunId && (
                  <div className={styles.row}>
                    <Link className={styles.button} href={`/r/${lastRunId}`}>LAST RUN RECAP</Link>
                  </div>
                )}
              </>
            )
          )}
        </>
      )}

      <div className={styles.row}>
        <Link className={styles.button} href="/leaderboard">LEADERBOARD</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
