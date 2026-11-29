'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Mover } from '@/lib/market/service';
import { ArcadeCard } from '../draft/ArcadeCard';
import styles from '../draft/draft.module.css';

const SLOTS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DST', 'COACH'] as const;
const SLOT_LABEL: Record<string, string> = { DST: 'D/ST' };

interface Movers {
  week: string;
  risers: Mover[];
  fallers: Mover[];
}

export default function MarketPage() {
  const [slot, setSlot] = useState<(typeof SLOTS)[number]>('QB');
  const [data, setData] = useState<Movers | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/market?slot=${slot}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? 'Something went wrong');
        return body as Movers;
      })
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [slot]);

  const list = (title: string, movers: Mover[]) => (
    <>
      <p className={styles.prompt}>{title}</p>
      {movers.length === 0 ? (
        <p className={styles.prompt}>NO CHANGES THIS WEEK</p>
      ) : (
        <div className={styles.row}>
          {movers.map((m) => (
            <div key={m.id}>
              <ArcadeCard card={m} price={m.price} />
              <p className={styles.prompt}>
                {m.change > 0 ? '+' : ''}
                {m.change} (WAS ${m.previousPrice})
              </p>
            </div>
          ))}
        </div>
      )}
    </>
  );

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>MARKET{data ? ` - WEEK OF ${data.week}` : ''}</h1>
      <div className={styles.slots} role="tablist" aria-label="Position">
        {SLOTS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={s === slot}
            className={`${styles.slot} ${s === slot ? styles.slotCurrent : ''}`}
            onClick={() => setSlot(s)}
          >
            {SLOT_LABEL[s] ?? s}
          </button>
        ))}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {data && list('BIGGEST RISERS', data.risers)}
      {data && list('BIGGEST FALLERS', data.fallers)}
      <div className={styles.actions}>
        <Link className={styles.button} href="/draft">DRAFT</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
