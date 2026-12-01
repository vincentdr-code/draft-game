'use client';

import { useEffect, useRef, useState } from 'react';
import type { Decision, Pending } from '@/lib/engine/types';
import { callLabel } from '@/lib/play/format';
import styles from '../../play.module.css';

export const CALL_LIMIT_MS = 5000;

interface Props {
  pending: Extract<Pending, { kind: 'call' }>;
  rbName: string;
  powerName: string;
  busy: boolean;
  onDecide: (d: Decision) => void;
}

export function CallPanel({ pending, rbName, powerName, busy, onDecide }: Props) {
  const [power, setPower] = useState(false);
  const [left, setLeft] = useState(CALL_LIMIT_MS);
  const sent = useRef(false);
  const latest = useRef({ onDecide });
  useEffect(() => {
    latest.current = { onDecide };
  });

  useEffect(() => {
    const started = performance.now();
    const id = setInterval(() => {
      const remaining = CALL_LIMIT_MS - (performance.now() - started);
      setLeft(Math.max(0, remaining));
      if (remaining <= 0 && !sent.current) {
        sent.current = true;
        clearInterval(id);
        const call = pending.offense === 'human' ? 'FEED' : 'BASE';
        latest.current.onDecide({ kind: 'call', call, power: false });
      }
    }, 100);
    return () => clearInterval(id);
  }, [pending.offense]);

  const choose = (call: (typeof pending.options)[number]) => {
    if (sent.current) return;
    sent.current = true;
    onDecide({ kind: 'call', call, power });
  };

  return (
    <section aria-label={pending.offense === 'human' ? 'Your offense' : 'Your defense'}>
      <p className={styles.text}>{pending.offense === 'human' ? 'YOUR BALL - HOW DO YOU ATTACK?' : 'THEIR BALL - HOW DO YOU DEFEND?'}</p>
      <div className={styles.timer} aria-hidden="true">
        <div className={styles.timerFill} style={{ width: `${(left / CALL_LIMIT_MS) * 100}%` }} />
      </div>
      <div className={styles.cards}>
        {pending.options.map((call, i) => {
          const label = callLabel(call, rbName);
          return (
            <button key={call} type="button" autoFocus={i === 0} className={styles.call} disabled={busy} onClick={() => choose(call)}>
              {label.title}
              <span className={styles.hint}>{label.hint}</span>
            </button>
          );
        })}
        {pending.powerAvailable && (
          <button
            type="button"
            className={`${styles.call} ${styles.power} ${power ? styles.powerOn : ''}`}
            aria-pressed={power}
            disabled={busy}
            onClick={() => setPower((v) => !v)}
          >
            COACH POWER: {powerName.toUpperCase()}
            <span className={styles.hint}>{power ? 'ON FOR THIS DRIVE' : 'TURN ON, THEN PICK A CALL'}</span>
          </button>
        )}
      </div>
    </section>
  );
}
