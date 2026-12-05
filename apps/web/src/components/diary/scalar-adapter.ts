import { EntryMutationSchema, type GenericEntry, type GenericTracker } from '@ownhealth/contracts';
import { formatLocalDateTime, isOutsideInputBounds, parseDecimal } from '@ownhealth/domain';

import { BLOOD_PRESSURE_MESSAGES } from './blood-pressure-adapter';
import type { KindAdapter } from './kind-adapter';

export type ScalarKind = 'numeric' | 'count' | 'duration';

export interface ScalarFormValues {
  readonly measuredAtLocal: string;
  readonly value: string;
  readonly hours: string;
  readonly minutes: string;
  readonly seconds: string;
  readonly note: string;
}

function integer(input: string, maximum = 2_147_483_647): number | null {
  if (!/^\d+$/.test(input)) return null;
  const value = Number(input);
  return Number.isSafeInteger(value) && value <= maximum ? value : null;
}

function dataFor(kind: ScalarKind, form: ScalarFormValues): GenericEntry['data'] | null {
  switch (kind) {
    case 'numeric': {
      const parsed = parseDecimal(form.value);
      return parsed.ok ? { kind, schemaVersion: 1, values: { value: parsed.value } } : null;
    }
    case 'count': {
      const count = integer(form.value);
      return count === null ? null : { kind, schemaVersion: 1, values: { count } };
    }
    case 'duration': {
      const hours = integer(form.hours);
      const minutes = integer(form.minutes, 59);
      const seconds = integer(form.seconds, 59);
      if (hours === null || minutes === null || seconds === null) return null;
      const total = hours * 3600 + minutes * 60 + seconds;
      return total > 2_147_483_647 ? null : { kind, schemaVersion: 1, values: { seconds: total } };
    }
  }
}

export function scalarValuesText(entry: GenericEntry, unit: string | null = null): string {
  const suffix = unit ? ` ${unit}` : '';
  switch (entry.data.kind) {
    case 'numeric':
      return `${entry.data.values.value}${suffix}`;
    case 'count':
      return `${String(entry.data.values.count)}${suffix || ' count'}`;
    case 'duration': {
      const seconds = entry.data.values.seconds;
      return `${String(Math.floor(seconds / 3600))} h ${String(Math.floor((seconds % 3600) / 60))} min${seconds % 60 ? ` ${String(seconds % 60)} s` : ''}`;
    }
    case 'blood_pressure':
      throw new Error('Expected a scalar entry.');
  }
}

export function createScalarAdapter(kind: ScalarKind): KindAdapter<ScalarFormValues> {
  const emptyForm = (): ScalarFormValues => ({
    measuredAtLocal: '',
    value: '',
    hours: '',
    minutes: '0',
    seconds: '0',
    note: '',
  });
  const formForEntry = (entry: GenericEntry, timeZone: string): ScalarFormValues => {
    if (entry.data.kind !== kind) throw new Error('Mismatched entry kind.');
    const form = {
      ...emptyForm(),
      measuredAtLocal: formatLocalDateTime(entry.occurredAt, timeZone),
      note: entry.note ?? '',
    };
    switch (entry.data.kind) {
      case 'numeric':
        return { ...form, value: entry.data.values.value };
      case 'count':
        return { ...form, value: String(entry.data.values.count) };
      case 'duration': {
        const seconds = entry.data.values.seconds;
        return {
          ...form,
          hours: String(Math.floor(seconds / 3600)),
          minutes: String(Math.floor((seconds % 3600) / 60)),
          seconds: String(seconds % 60),
        };
      }
    }
    throw new Error('Expected a scalar entry.');
  };
  const boundarySignature = (form: ScalarFormValues, tracker?: GenericTracker): string | null => {
    const data = dataFor(kind, form);
    if (!data || !tracker) return null;
    const raw =
      data.kind === 'numeric'
        ? data.values.value
        : data.kind === 'count'
          ? String(data.values.count)
          : data.kind === 'duration'
            ? String(data.values.seconds)
            : null;
    return raw !== null && isOutsideInputBounds(raw, tracker.inputMin, tracker.inputMax)
      ? raw
      : null;
  };
  return {
    kind,
    messages: {
      ...BLOOD_PRESSURE_MESSAGES,
      notReady: 'Tracker setup is still in progress.',
      trackerNotInitialized: 'The tracker is not ready yet. Retry setup.',
      setupFailed: 'Tracker setup failed. Retry.',
      setupUnreachable: 'The server could not be reached. Retry tracker setup.',
      invalidValues:
        kind === 'numeric'
          ? 'Enter a plain decimal with at most six fractional digits and twelve integer digits.'
          : kind === 'count'
            ? 'Enter a whole-number count between 0 and 2147483647.'
            : 'Enter whole hours, minutes from 0 to 59, and seconds from 0 to 59, totalling at most 2147483647 seconds.',
    },
    emptyForm,
    formForEntry,
    isDirty: (form, editing, editingTime, timeZone) => {
      if (!editing)
        return (
          form.value !== '' ||
          form.hours !== '' ||
          form.minutes !== '0' ||
          form.seconds !== '0' ||
          form.note !== ''
        );
      if (!timeZone) return true;
      const saved = formForEntry(editing, timeZone);
      return (Object.keys(saved) as (keyof ScalarFormValues)[]).some(
        (field) => (field !== 'measuredAtLocal' || editingTime) && form[field] !== saved[field],
      );
    },
    boundarySignature,
    resetsBoundaryConfirmation: (field) => ['value', 'hours', 'minutes', 'seconds'].includes(field),
    createMutation: (form, entityId, mutationId, timeZone) => {
      const data = dataFor(kind, form);
      if (!data) return null;
      const parsed = EntryMutationSchema.safeParse({
        entityId,
        mutationId,
        operation: 'create',
        baseVersion: null,
        payload: {
          data,
          measurementTime: { measuredAtLocal: form.measuredAtLocal, timeZone },
          note: form.note || null,
          measurementSessionId: null,
        },
      });
      return parsed.success ? parsed.data : null;
    },
    updateMutation: (form, editing, editingTime, timeZone, measurementSessionId, mutationId) => {
      const data = dataFor(kind, form);
      if (!data) return null;
      const parsed = EntryMutationSchema.safeParse({
        entityId: editing.id,
        mutationId,
        operation: 'update',
        baseVersion: editing.version,
        payload: {
          data,
          ...(editingTime
            ? { measurementTime: { measuredAtLocal: form.measuredAtLocal, timeZone } }
            : {}),
          note: form.note || null,
          measurementSessionId,
        },
      });
      return parsed.success ? parsed.data : null;
    },
    valuesText: scalarValuesText,
  };
}

export const numericAdapter = createScalarAdapter('numeric');
export const countAdapter = createScalarAdapter('count');
export const durationAdapter = createScalarAdapter('duration');
