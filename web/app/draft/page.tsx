'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DraftView } from '@/lib/draft/view';
import { ArcadeCard } from './ArcadeCard';
import styles from './draft.module.css';

const SLOT_LABEL: Record<string, string> = { DST: 'D/ST' };

async function send(url: string, body?: unknown): Promise<DraftView> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong');
  return data;
}

export default function DraftPage() {
  const [view, setView] = useState<DraftView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    send('/api/drafts')
      .then((v) => alive && setView(v))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  function run(action: () => Promise<DraftView>) {
    setBusy(true);
    setError(null);
    action()
      .then(setView)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }

  if (!view) {
    return (
      <main className={styles.screen}>
        <h1 className={styles.title}>DRAFT</h1>
        <p className={styles.prompt}>{error ?? 'LOADING...'}</p>
      </main>
    );
  }

  const spent = view.cap - view.capLeft;
  const pickedSlots = new Set(view.picks.map((p) => p.slot));

  return (
    <main className={styles.screen}>
      <h1 className={styles.title}>DRAFT</h1>
      <div className={styles.hud}>
        <div className={styles.cap}>
          CAP LEFT ${view.capLeft} / ${view.cap}
          <div className={styles.capBar}>
            <div className={styles.capFill} style={{ width: `${(view.capLeft / view.cap) * 100}%` }} />
          </div>
        </div>
        <div className={styles.slots} aria-label="Draft order">
          {view.slotOrder.map((slot) => (
            <span
              key={slot}
              className={`${styles.slot} ${slot === view.currentSlot ? styles.slotCurrent : ''} ${pickedSlots.has(slot) ? styles.slotDone : ''}`}
            >
              {SLOT_LABEL[slot] ?? slot}
            </span>
          ))}
        </div>
      </div>

      {view.status === 'active' && view.currentSlot && (
        <>
          <p className={styles.prompt}>PICK YOUR {SLOT_LABEL[view.currentSlot] ?? view.currentSlot}</p>
          <div className={styles.row}>
            {view.options.map((o) => (
              <ArcadeCard
                key={o.id}
                card={o}
                price={o.price}
                disabled={busy || !o.affordable}
                onPick={() => run(() => send(`/api/drafts/${view.id}/pick`, { cardId: o.id }))}
              />
            ))}
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              disabled={busy || !view.rerollAvailable}
              onClick={() => run(() => send(`/api/drafts/${view.id}/reroll`))}
            >
              {view.rerollAvailable ? 'REROLL (1 LEFT)' : 'REROLL USED'}
            </button>
          </div>
        </>
      )}

      {view.status === 'complete' && (
        <div className={styles.summary}>
          <h2>TEAM COMPLETE</h2>
          <div className={styles.rating}>TEAM {view.teamRating?.toFixed(1)}</div>
          <p className={styles.prompt}>SPENT ${spent} OF ${view.cap}</p>
          <div className={styles.actions}>
            <button type="button" className={styles.button} disabled>
              CHAMPIONS GAUNTLET: COMING SOON
            </button>
            <button type="button" className={styles.button} disabled={busy} onClick={() => run(() => send('/api/drafts'))}>
              DRAFT AGAIN
            </button>
          </div>
        </div>
      )}

      {view.picks.length > 0 && (
        <>
          <p className={styles.prompt}>YOUR TEAM</p>
          <div className={styles.row}>
            {view.picks.map((p) => (
              <ArcadeCard key={p.id} card={p} price={p.price} rating={p.rating} />
            ))}
          </div>
        </>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <Link className={styles.button} href="/market">MARKET</Link>
        <Link className={styles.button} href="/">HOME</Link>
      </div>
    </main>
  );
}
