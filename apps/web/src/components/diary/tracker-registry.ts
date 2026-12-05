import { TRACKER_KIND_RULES, type TrackerKind } from '@ownhealth/domain';

import { Dashboard } from '../dashboard/dashboard';
import { DataTable } from '../dashboard/data-table';
import { bloodPressureAdapter } from './blood-pressure-adapter';
import type { KindAdapter } from './diary-machine';
import { EntryForm } from './entry-form';
import { ReadingRow } from './reading-row';

type WebTrackerDefinition =
  | {
      readonly exposed: true;
      readonly rules: (typeof TRACKER_KIND_RULES)[TrackerKind];
      readonly adapter: KindAdapter;
      readonly form: typeof EntryForm;
      readonly row: typeof ReadingRow;
      readonly dashboard: typeof Dashboard;
      readonly table: typeof DataTable;
    }
  | {
      readonly exposed: false;
      readonly rules: (typeof TRACKER_KIND_RULES)[TrackerKind];
    };

export const TRACKER_WEB_REGISTRY = {
  blood_pressure: {
    exposed: true,
    rules: TRACKER_KIND_RULES.blood_pressure,
    adapter: bloodPressureAdapter,
    form: EntryForm,
    row: ReadingRow,
    dashboard: Dashboard,
    table: DataTable,
  },
  numeric: { exposed: false, rules: TRACKER_KIND_RULES.numeric },
  count: { exposed: false, rules: TRACKER_KIND_RULES.count },
  duration: { exposed: false, rules: TRACKER_KIND_RULES.duration },
} as const satisfies Record<TrackerKind, WebTrackerDefinition>;
