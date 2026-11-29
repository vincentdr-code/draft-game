'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client/fetchJson';
import { SLOTS } from '@/lib/engine/types';
import { SLOT_LABEL } from '@/lib/draft/labels';
import type { Mover, marketMovers } from '@/lib/market/service';
import { ArcadeCard } from '../draft/ArcadeCard';
import styles from '../draft/draft.module.css';

type Movers = Awaited<ReturnType<typeof marketMovers>>;

export default function MarketPage() {
  const [slot, setSlot] = useState<(typeof SLOTS)[number]>('QB');
  const [data, setData] = useState<Movers | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchJson<Movers>(`/api/market?slot=${slot}`)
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
      <div className={styles.slots} role="group" aria-label="Position">
        {SLOTS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={s === slot}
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
