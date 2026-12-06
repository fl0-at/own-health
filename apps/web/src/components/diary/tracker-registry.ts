import { TRACKER_KIND_RULES, type TrackerKind } from '@ownhealth/domain';

import { Dashboard } from '../dashboard/dashboard';
import { DataTable } from '../dashboard/data-table';
import { bloodPressureAdapter } from './blood-pressure-adapter';
import type { KindAdapter } from './kind-adapter';
import { EntryForm } from './entry-form';
import { ReadingRow } from './reading-row';
import { countAdapter, durationAdapter, numericAdapter } from './scalar-adapter';
import { ScalarEntryForm } from './scalar-form';
import { GenericEntryRow } from './generic-entry-row';
import { NumericChart, CountChart, DurationChart } from '../dashboard/scalar-chart';

type WebTrackerDefinition =
  | {
      readonly exposed: true;
      readonly rules: (typeof TRACKER_KIND_RULES)[TrackerKind];
      readonly adapter: KindAdapter;
      readonly form: typeof EntryForm | typeof ScalarEntryForm;
      readonly row: typeof ReadingRow | typeof GenericEntryRow;
      readonly dashboard?: typeof Dashboard;
      readonly table?: typeof DataTable;
      readonly chart?: typeof NumericChart;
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
  numeric: {
    exposed: true,
    rules: TRACKER_KIND_RULES.numeric,
    adapter: numericAdapter,
    form: ScalarEntryForm,
    row: GenericEntryRow,
    chart: NumericChart,
  },
  count: {
    exposed: true,
    rules: TRACKER_KIND_RULES.count,
    adapter: countAdapter,
    form: ScalarEntryForm,
    row: GenericEntryRow,
    chart: CountChart,
  },
  duration: {
    exposed: true,
    rules: TRACKER_KIND_RULES.duration,
    adapter: durationAdapter,
    form: ScalarEntryForm,
    row: GenericEntryRow,
    chart: DurationChart,
  },
} as const satisfies Record<TrackerKind, WebTrackerDefinition>;
