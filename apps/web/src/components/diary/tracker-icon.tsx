import type { GenericTracker } from '@ownhealth/contracts';
import {
  chartLine,
  cigarette,
  coffee,
  hash,
  heartbeat,
  scales,
  timer,
  type IconData,
} from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import styles from './tracker-icon.module.css';

/** The Phosphor icon of a tracker: built-in trackers by key, generic ones by kind. */
function trackerIcon(tracker: GenericTracker): IconData {
  if (tracker.kind === 'blood_pressure') return heartbeat;
  switch (tracker.builtinKey) {
    case 'weight':
      return scales;
    case 'coffee':
      return coffee;
    case 'cigarettes':
      return cigarette;
    default:
      break;
  }
  switch (tracker.kind) {
    case 'numeric':
      return chartLine;
    case 'duration':
      return timer;
    case 'count':
      return hash;
  }
}

export function TrackerIcon({ tracker }: { readonly tracker: GenericTracker }) {
  return <Icon className={styles.icon} icon={trackerIcon(tracker)} />;
}
