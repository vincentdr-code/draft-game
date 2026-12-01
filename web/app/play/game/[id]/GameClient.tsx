'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchJson } from '@/lib/client/fetchJson';
import type { Decision } from '@/lib/engine/types';
import { askAfterRun } from '@/lib/nps/askNps';
import { clockLabel } from '@/lib/play/format';
import { drivePlays } from '@/lib/play/plays';
import { GAUNTLET_LENGTH } from '@/lib/play/schedule';
import type { GameView } from '@/lib/play/types';
import styles from '../../play.module.css';
import { CallPanel } from './CallPanel';
import { ClutchPanel } from './ClutchPanel';
import { Field, type FieldMove } from './Field';

const PLAY_MS = 700;

export function GameClient({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [view, setView] = useState<GameView | null>(null);
  /** Drives already shown, and plays shown of the next one. */
  const [shown, setShown] = useState({ drive: 0, play: 0 });
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => {
    setError(null);
    setAttempt((a) => a + 1);
    return fetchJson<GameView>(`/api/games/${gameId}`)
      .then((v) => {
        setView(v);
        // A reload jumps to the present instead of replaying the whole game.
        setShown({ drive: v.drives.length, play: 0 });
      })
      .catch((e: Error) => setError(e.message));
  }, [gameId]);

  useEffect(() => {
    let alive = true;
    fetchJson<GameView>(`/api/games/${gameId}`)
      .then((v) => {
        if (!alive) return;
        setView(v);
        setShown({ drive: v.drives.length, play: 0 });
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [gameId]);

  const drive = view?.drives[shown.drive];
  const plays = useMemo(() => (view && drive ? drivePlays(drive, view.names) : []), [view, drive]);
  const animating = Boolean(drive);

  // NPS: ask once, about 1.5 s after the end banner of a run that ended on this screen.
  const asked = useRef(false);
  const runEnding = view && !animating && view.status === 'done' ? view.run.status : 'active';
  useEffect(() => {
    if (!view || asked.current || (runEnding !== 'won' && runEnding !== 'lost')) return;
    const run = { mode: view.mode, wins: view.run.wins, ended: runEnding === 'won' ? 'dynasty' : 'loss' } as const;
    const id = setTimeout(() => {
      asked.current = true;
      askAfterRun(run);
    }, 1500);
    return () => clearTimeout(id);
  }, [runEnding, view]);

  useEffect(() => {
    if (!drive) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id = setTimeout(
      () => setShown((s) => (s.play + 1 < plays.length ? { ...s, play: s.play + 1 } : { drive: s.drive + 1, play: 0 })),
      (reduced ? PLAY_MS * 1.5 : PLAY_MS) / speed,
    );
    return () => clearTimeout(id);
  }, [drive, plays.length, shown.play, speed]);

  const current = plays[shown.play];
  const lastShown = view && shown.drive > 0 ? view.drives[shown.drive - 1] : undefined;
  const move = useMemo<FieldMove>(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return current && drive
      ? { yard: current.yard, rightward: drive.offense === 'human', durationMs: reduced ? 0 : PLAY_MS / speed - 100 }
      : { yard: 25, rightward: view?.pending?.offense !== 'opponent', durationMs: 0 };
  }, [current, drive, speed, view]);

  const decide = useCallback(
    (decision: Decision) => {
      if (!view) return;
      setBusy(true);
      setError(null);
      fetchJson<GameView>(`/api/games/${gameId}/decision`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ promptIndex: view.promptIndex, decision }),
      })
        .then(setView)
        .catch((e: Error) => setError(e.message))
        .finally(() => setBusy(false));
    },
    [gameId, view],
  );

  if (!view) {
    return (
      <main className={styles.screen}>
        <p className={styles.text}>{error ?? 'LOADING...'}</p>
        {error && <button type="button" className={styles.button} onClick={load}>RETRY</button>}
      </main>
    );
  }

  // The scoreboard counts only drives already shown, so it never spoils the animation.
  const score = view.drives.slice(0, shown.drive).reduce(
    (s, d) => ({ ...s, [d.offense]: s[d.offense] + d.points }),
    { human: 0, opponent: 0 },
  );
  const quarter = drive?.quarter ?? view.state.quarter;
  const clock = drive?.clockStart ?? view.state.elapsed;
  const finished = !animating && view.status === 'done';

  const next = () => {
    setBusy(true);
    fetchJson<GameView>(`/api/runs/${view.runId}/game`, { method: 'POST' })
      .then((g) => router.push(`/play/game/${g.id}`))
      .catch((e: Error) => {
        setError(e.message);
        setBusy(false);
      });
  };

  return (
    <main className={styles.screen}>
      <p className={styles.text}>
        {view.mode === 'champions' ? `CHAMPIONS GAUNTLET - GAME ${view.number} OF ${GAUNTLET_LENGTH}` : `SHUFFLE - GAME ${view.number}`}
        <br />
        {view.opponent.name} - {view.opponent.subtitle.toUpperCase()}
      </p>
      <div className={styles.scoreboard}>
        <div>YOU<span className={styles.score}>{score.human}</span></div>
        <div className={styles.clock}>{clockLabel(quarter, clock, quarter >= 5)}</div>
        <div>{view.opponent.name}<span className={styles.score}>{score.opponent}</span></div>
      </div>
      <Field move={move} youColor={view.youColors.primary} themColor={view.opponent.colors.primary} />
      <div className={styles.ticker} aria-live="polite">
        {current?.text ?? (lastShown ? drivePlays(lastShown, view.names).at(-1)!.text : 'KICKOFF')}
      </div>

      {animating && (
        <div className={styles.row}>
          <button type="button" className={styles.button} aria-pressed={speed === 2} onClick={() => setSpeed(speed === 1 ? 2 : 1)}>
            SPEED {speed}X
          </button>
          <button type="button" className={styles.button} onClick={() => setShown({ drive: view.drives.length, play: 0 })}>
            SKIP TO NEXT DECISION
          </button>
        </div>
      )}

      {!animating && view.pending?.kind === 'call' && (
        <CallPanel key={`${view.promptIndex}-${attempt}`} pending={view.pending} rbName={view.names.human.RB} powerName={view.powerName} busy={busy} onDecide={decide} />
      )}
      {!animating && view.pending?.kind === 'clutch' && (
        <ClutchPanel key={`${view.promptIndex}-${attempt}`} pending={view.pending} busy={busy} onDecide={decide} />
      )}

      {finished && view.result && (
        <section aria-live="polite">
          <p className={styles.banner}>
            {view.run.status === 'won' ? 'DYNASTY!' : view.result.winner === 'human' ? 'YOU WIN' : 'YOU LOSE'}
          </p>
          <p className={styles.text}>
            FINAL {view.result.score.human}-{view.result.score.opponent}
            {view.result.overtime ? ' (OT)' : ''} - RUN WINS: {view.run.wins}
          </p>
          <div className={styles.row}>
            {view.run.status === 'active' && (
              <button type="button" className={styles.button} disabled={busy} onClick={next}>NEXT GAME</button>
            )}
            <Link className={styles.button} href="/play">{view.run.status === 'active' ? 'RUN PROGRESS' : 'PLAY AGAIN'}</Link>
            {view.run.status !== 'active' && <Link className={styles.button} href={`/r/${view.runId}`}>RUN RECAP</Link>}
            <Link className={styles.button} href="/leaderboard">LEADERBOARD</Link>
          </div>
        </section>
      )}
      {!finished && !animating && !view.pending && (
        <div className={styles.row}><Link className={styles.button} href="/play">THIS RUN IS OVER - BACK</Link></div>
      )}

      {error && (
        <>
          <p className={styles.error} role="alert">{error}</p>
          <div className={styles.row}>
            <button type="button" className={styles.button} onClick={load}>RELOAD GAME</button>
            <Link className={styles.button} href="/play">PLAY SCREEN</Link>
          </div>
        </>
      )}
    </main>
  );
}
