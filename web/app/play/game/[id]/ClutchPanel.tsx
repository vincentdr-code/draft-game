'use client';

import { useEffect, useRef, useState } from 'react';
import { MIN_TAP_MS } from '@/lib/engine/clutch';
import { CLUTCH_LIMIT_MS, needlePosition } from '@/lib/engine/needle';
import type { ClutchOption, Decision, Pending } from '@/lib/engine/types';
import { clutchLabel } from '@/lib/play/format';
import styles from '../../play.module.css';

interface Props {
  pending: Extract<Pending, { kind: 'clutch' }>;
  busy: boolean;
  onDecide: (d: Decision) => void;
}

const pct = (v: number) => `${Math.min(100, Math.max(0, v * 100))}%`;

export function ClutchPanel({ pending, busy, onDecide }: Props) {
  const side = pending.offense === 'human' ? 'offense' : 'defense';
  const [option, setOption] = useState<ClutchOption | null>(null);
  const [position, setPosition] = useState(() => needlePosition(pending.needle, 0));
  const startedAt = useRef(0);
  const sent = useRef(false);
  const latest = useRef(onDecide);
  useEffect(() => {
    latest.current = onDecide;
  });

  useEffect(() => {
    if (!option) return;
    startedAt.current = performance.now();
    let frame = 0;
    const tick = () => {
      const ms = performance.now() - startedAt.current;
      if (ms >= CLUTCH_LIMIT_MS) {
        if (!sent.current) {
          sent.current = true;
          latest.current({ kind: 'clutch', option, tapMs: null });
        }
        return;
      }
      setPosition(needlePosition(pending.needle, ms));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [option, pending.needle]);

  const tap = () => {
    if (!option || sent.current) return;
    const tapMs = performance.now() - startedAt.current;
    if (tapMs < MIN_TAP_MS || tapMs > CLUTCH_LIMIT_MS) return;
    sent.current = true;
    setPosition(needlePosition(pending.needle, tapMs));
    onDecide({ kind: 'clutch', option, tapMs });
  };

  if (!option) {
    return (
      <section aria-label="Clutch moment">
        <p className={styles.banner}>CLUTCH MOMENT</p>
        <div className={styles.cards}>
          {pending.options.map((o, i) => {
            const label = clutchLabel(o, side);
            return (
              <button key={o} type="button" autoFocus={i === 0} className={styles.call} disabled={busy} onClick={() => setOption(o)}>
                {label.title}
                <span className={styles.hint}>{label.hint}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const zone = pending.zones[option];
  return (
    <section aria-label="Timing meter">
      <p className={styles.text}>TAP WHEN THE NEEDLE IS IN THE GREEN</p>
      <div className={styles.meter} aria-hidden="true">
        <div className={styles.yellowZone} style={{ left: pct(zone.center - zone.yellow), right: pct(1 - zone.center - zone.yellow) }} />
        <div className={styles.greenZone} style={{ left: pct(zone.center - zone.green), right: pct(1 - zone.center - zone.green) }} />
        <div className={styles.needle} style={{ left: pct(position) }} />
      </div>
      <div className={styles.cards}>
        <button type="button" autoFocus className={styles.call} disabled={busy} onPointerDown={tap} onClick={(e) => e.detail === 0 && tap()}>
          TAP!
          <span className={styles.hint}>CLICK, TOUCH, SPACE OR ENTER</span>
        </button>
      </div>
    </section>
  );
}
