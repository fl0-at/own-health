'use client';

import Link from 'next/link';
import { useId } from 'react';

import { useDiary } from '../diary/diary-provider';
import { ReadingRow } from '../diary/reading-row';
import { ArrowRightIcon } from '../ui/icons';
import styles from './recent-readings-card.module.css';

const RECENT_LIMIT = 5;

/**
 * The newest readings of the active range, read-only. Editing and deleting
 * live on the history page this card links to.
 */
export function RecentReadingsCard({ className }: { readonly className?: string | undefined }) {
  const { timeZone, trackerReady, entries, loadingEntries, historyError } = useDiary();
  const titleId = useId();
  const recent = entries.slice(0, RECENT_LIMIT);

  let body;
  if (historyError) {
    body = (
      <p className="callout callout-error" role="alert">
        {historyError.message}
      </p>
    );
  } else if (!trackerReady || (loadingEntries && entries.length === 0)) {
    body = (
      <p className={styles.placeholder} role="status">
        Loading recent readings…
      </p>
    );
  } else if (recent.length === 0) {
    body = <p className={styles.placeholder}>Nothing recorded in this range yet.</p>;
  } else {
    body = (
      <ol className={styles.list}>
        {recent.map((entry) => (
          <li key={entry.id}>
            <ReadingRow entry={entry} timeZone={timeZone} />
          </li>
        ))}
      </ol>
    );
  }

  return (
    <section
      className={className ? `${styles.card} ${className}` : styles.card}
      aria-labelledby={titleId}
    >
      <h3 id={titleId} className={styles.title}>
        Recent readings
      </h3>
      <p className={styles.subtitle}>Newest first, in the selected range.</p>
      <div className={styles.body}>{body}</div>
      <Link className={styles.link} href="/history">
        View all readings
        <ArrowRightIcon />
      </Link>
    </section>
  );
}
