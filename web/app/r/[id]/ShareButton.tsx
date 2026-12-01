'use client';

import { useState } from 'react';
import { shareText } from '@/lib/recap/text';
import styles from './recap.module.css';

/** Shares with the phone's share sheet when there is one, otherwise copies the text. */
export function ShareButton({ headline }: { headline: string }) {
  const [label, setLabel] = useState('SHARE');
  const share = async () => {
    const url = window.location.href;
    const text = shareText(headline, url);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'PlayDynasty', text: shareText(headline, '').trim(), url });
        return;
      }
      await navigator.clipboard.writeText(text);
      setLabel('COPIED!');
    } catch {
      setLabel('COPY FAILED');
    }
    setTimeout(() => setLabel('SHARE'), 2000);
  };
  return (
    <button type="button" className={styles.button} onClick={share} aria-live="polite">
      {label}
    </button>
  );
}
