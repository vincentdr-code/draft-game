'use client';

import { useEffect, useRef, useState } from 'react';
import styles from '../../play.module.css';
import { createField, type FieldController } from './fieldScene';

export interface FieldMove {
  yard: number;
  rightward: boolean;
  durationMs: number;
}

/** The pixel field. If Phaser fails to load, the game stays playable from the text below it. */
export function Field({ move, youColor, themColor }: { move: FieldMove; youColor: string; themColor: string }) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<FieldController | null>(null);
  const latest = useRef(move);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    createField(host.current!, youColor, themColor)
      .then((c) => {
        if (cancelled) return c.destroy();
        controller.current = c;
        c.moveBall(latest.current.yard, latest.current.rightward, 0);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      controller.current?.destroy();
      controller.current = null;
    };
  }, [youColor, themColor]);

  useEffect(() => {
    latest.current = move;
    controller.current?.moveBall(move.yard, move.rightward, move.durationMs);
  }, [move]);

  if (failed) return <p className={styles.text}>THE FIELD COULD NOT LOAD. FOLLOW THE PLAY TEXT.</p>;
  return <div ref={host} className={styles.field} aria-hidden="true" />;
}
