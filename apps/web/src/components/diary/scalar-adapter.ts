import { EntryMutationSchema, type GenericEntry, type GenericTracker } from '@ownhealth/contracts';
import {
  formatExactDecimal,
  formatLocalDateTime,
  isOutsideInputBounds,
  parseLocalizedDecimal,
  relocalizeDecimalInput,
} from '@ownhealth/domain';

import { BLOOD_PRESSURE_MESSAGES } from './blood-pressure-adapter';
import type { MessageKey } from '../i18n/ui-message';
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
  const text = input.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value <= maximum ? value : null;
}

function dataFor(
  kind: ScalarKind,
  form: ScalarFormValues,
  locale: string,
): GenericEntry['data'] | null {
  switch (kind) {
    case 'numeric': {
      // Surrounding spaces are ignored; spaces inside the number are rejected.
      const parsed = parseLocalizedDecimal(form.value, locale);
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

export function createScalarAdapter(kind: ScalarKind): KindAdapter<ScalarFormValues> {
  const emptyForm = (): ScalarFormValues => ({
    measuredAtLocal: '',
    value: '',
    hours: '',
    minutes: '0',
    seconds: '0',
    note: '',
  });
  const formForEntry = (
    entry: GenericEntry,
    timeZone: string,
    locale: string,
  ): ScalarFormValues => {
    if (entry.data.kind !== kind) throw new Error('Mismatched entry kind.');
    const form = {
      ...emptyForm(),
      measuredAtLocal: formatLocalDateTime(entry.occurredAt, timeZone),
      note: entry.note ?? '',
    };
    switch (entry.data.kind) {
      case 'numeric':
        return { ...form, value: formatExactDecimal(entry.data.values.value, locale) };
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
  const boundarySignature = (
    form: ScalarFormValues,
    locale: string,
    tracker?: GenericTracker,
  ): string | null => {
    const data = dataFor(kind, form, locale);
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
  const invalidValues: MessageKey =
    kind === 'numeric'
      ? 'diary.validation.numeric'
      : kind === 'count'
        ? 'diary.validation.count'
        : 'diary.validation.duration';
  return {
    kind,
    messages: {
      ...BLOOD_PRESSURE_MESSAGES,
      notReady: 'diary.tracker.notReady',
      trackerNotInitialized: 'diary.tracker.notInitialized',
      setupFailed: 'diary.tracker.setupFailed',
      setupUnreachable: 'diary.tracker.setupUnreachable',
      invalidValues,
    },
    // Text that is not a decimal in the UI language gets the generic separator hint.
    invalidValues: (form, locale) => {
      if (kind === 'numeric' && form.value.trim() !== '') {
        const parsed = parseLocalizedDecimal(form.value, locale);
        if (!parsed.ok && parsed.error === 'not_a_decimal') return 'common.decimalFormat';
      }
      return invalidValues;
    },
    emptyForm,
    formForEntry,
    ...(kind === 'numeric'
      ? {
          relocalizeForm: (form: ScalarFormValues, from: string, to: string) => ({
            ...form,
            value: relocalizeDecimalInput(form.value, from, to),
          }),
        }
      : {}),
    isDirty: (form, editing, editingTime, timeZone, locale) => {
      if (!editing)
        return (
          form.value !== '' ||
          form.hours !== '' ||
          form.minutes !== '0' ||
          form.seconds !== '0' ||
          form.note !== ''
        );
      if (!timeZone) return true;
      const saved = formForEntry(editing, timeZone, locale);
      return (Object.keys(saved) as (keyof ScalarFormValues)[]).some(
        (field) => (field !== 'measuredAtLocal' || editingTime) && form[field] !== saved[field],
      );
    },
    boundarySignature,
    resetsBoundaryConfirmation: (field) => ['value', 'hours', 'minutes', 'seconds'].includes(field),
    createMutation: (form, entityId, mutationId, timeZone, locale) => {
      const data = dataFor(kind, form, locale);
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
    updateMutation: (
      form,
      editing,
      editingTime,
      timeZone,
      measurementSessionId,
      mutationId,
      locale,
    ) => {
      const data = dataFor(kind, form, locale);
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
  };
}

export const numericAdapter = createScalarAdapter('numeric');
export const countAdapter = createScalarAdapter('count');
export const durationAdapter = createScalarAdapter('duration');
