import type { GenericTracker } from '@ownhealth/contracts';

import { BrandMark } from '../ui/icons';
import styles from './tracker-icon.module.css';

export function TrackerIcon({ tracker }: { readonly tracker: GenericTracker }) {
  if (tracker.kind === 'blood_pressure') return <BrandMark />;
  return (
    <svg
      className={styles.icon}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      focusable="false"
    >
      {tracker.kind === 'numeric' ? (
        <>
          <path d="M4 20V4h16" />
          <path d="M8 15l4-5 4 3 4-7" />
        </>
      ) : tracker.kind === 'duration' ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 6v6l4 2" />
        </>
      ) : (
        <>
          <path d="M8 4L6 20M16 4l-2 16M3 9h18M2 15h18" />
          {tracker.builtinKey === 'coffee' ? <path d="M19 3h3v3" /> : null}
        </>
      )}
    </svg>
  );
}
