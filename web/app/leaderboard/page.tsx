'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client/fetchJson';
import type { LeaderRow, Scope } from '@/lib/leaderboard/service';
import type { Mode } from '@/lib/play/types';
import styles from '../play/play.module.css';

export default function LeaderboardPage() {
  const [mode, setMode] = useState<Mode>('champions');
  const [scope, setScope] = useState<Scope>('week');
  const [data, setData] = useState<{ key: string; rows: LeaderRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = `${mode}-${scope}`;
  const rows = data?.key === key ? data.rows : null;

  useEffect(() => {
    let alive = true;
    fetchJson<LeaderRow[]>(`/api/leaderboard?mode=${mode}&scope=${scope}`)
      .then((r) => {
        if (!alive) return;
        setData({ key: `${mode}-${scope}`, rows: r });
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [mode, scope]);

  const toggle = <T extends string>(value: T, current: T, set: (v: T) => void, label: string) => (
    <button type="button" className={styles.button} aria-pressed={value === current} onClick={() => set(value)}>
      {value === current ? `> ${label}` : label}
    </button>
  );

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>LEADERBOARD</h1>
      <div className={styles.row}>
        {toggle<Mode>('champions', mode, setMode, 'CHAMPIONS')}
        {toggle<Mode>('shuffle', mode, setMode, 'SHUFFLE')}
      </div>
      <div className={styles.row}>
        {toggle<Scope>('week', scope, setScope, 'THIS WEEK')}
        {toggle<Scope>('all', scope, setScope, 'ALL TIME')}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!rows && !error && <p className={styles.text}>LOADING...</p>}
      {rows?.length === 0 && <p className={styles.text}>NO RUNS YET. BE THE FIRST.</p>}
      {rows && rows.length > 0 && (
        <table className={styles.table}>
          <thead>
            <tr><th>#</th><th>NAME</th><th>WINS</th><th>+/-</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rank} className={r.you ? styles.you : undefined}>
                <td>{r.rank}</td>
                <td>{r.name}{r.dynasty ? ' - DYNASTY' : ''}{r.you ? ' (YOU)' : ''}</td>
                <td>{r.wins}</td>
                <td>{r.pointDiff > 0 ? `+${r.pointDiff}` : r.pointDiff}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={styles.row}>
        <Link className={styles.button} href="/play">PLAY</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
