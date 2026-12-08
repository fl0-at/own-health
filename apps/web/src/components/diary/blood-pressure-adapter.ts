import {
  CreateBloodPressureEntryRequestSchema,
  EntryMutationSchema,
  UpdateBloodPressureEntryRequestSchema,
  type BloodPressureEntry,
  type EntryMutation,
  type GenericEntry,
} from '@ownhealth/contracts';
import { formatLocalDateTime } from '@ownhealth/domain';

import type { KindAdapter, KindMessages } from './kind-adapter';

export interface EntryFormValues {
  readonly measuredAtLocal: string;
  readonly systolicMmhg: string;
  readonly diastolicMmhg: string;
  readonly pulseBpm: string;
  readonly note: string;
  readonly arm: string;
  readonly posture: string;
}

export const EMPTY_FORM: EntryFormValues = {
  measuredAtLocal: '',
  systolicMmhg: '',
  diastolicMmhg: '',
  pulseBpm: '',
  note: '',
  arm: '',
  posture: '',
};

export function formForEntry(entry: BloodPressureEntry, timeZone: string): EntryFormValues {
  return {
    measuredAtLocal: formatLocalDateTime(entry.occurredAt, timeZone),
    systolicMmhg: String(entry.systolicMmhg),
    diastolicMmhg: String(entry.diastolicMmhg),
    pulseBpm: entry.pulseBpm === null ? '' : String(entry.pulseBpm),
    note: entry.note ?? '',
    arm: entry.arm ?? '',
    posture: entry.posture ?? '',
  };
}

export function bloodPressureEntry(entry: GenericEntry): BloodPressureEntry {
  if (entry.data.kind !== 'blood_pressure') {
    throw new Error('Expected a blood-pressure entry.');
  }
  return {
    id: entry.id,
    trackerId: entry.trackerId,
    kind: entry.data.kind,
    occurredAt: entry.occurredAt,
    originalTimezone: entry.originalTimezone,
    originalUtcOffsetMinutes: entry.originalUtcOffsetMinutes,
    ...entry.data.values,
    note: entry.note,
    version: entry.version,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

export function isFormDirty(
  form: EntryFormValues,
  editing: BloodPressureEntry | null,
  editingTime: boolean,
  timeZone: string | null,
): boolean {
  if (!editing) {
    return (
      form.systolicMmhg !== '' ||
      form.diastolicMmhg !== '' ||
      form.pulseBpm !== '' ||
      form.note !== '' ||
      form.arm !== '' ||
      form.posture !== ''
    );
  }
  if (!timeZone) return true;
  const saved = formForEntry(editing, timeZone);
  return (Object.keys(saved) as (keyof EntryFormValues)[]).some(
    (field) => (field !== 'measuredAtLocal' || editingTime) && form[field] !== saved[field],
  );
}

export function hasStorageBoundary(values: readonly string[]): boolean {
  // Compared by value, so " 999" or "0999" cannot skip the confirmation.
  return values.some((value) => {
    const text = value.trim();
    return text !== '' && (Number(text) === 1 || Number(text) === 999);
  });
}

function entryInput(form: EntryFormValues) {
  return {
    systolicMmhg: Number(form.systolicMmhg),
    diastolicMmhg: Number(form.diastolicMmhg),
    pulseBpm: form.pulseBpm ? Number(form.pulseBpm) : null,
    note: form.note || null,
    arm: form.arm || null,
    posture: form.posture || null,
  };
}

export function createBloodPressureMutation(
  form: EntryFormValues,
  id: string,
  timeZone: string,
  mutationId: string,
): EntryMutation | null {
  const input = CreateBloodPressureEntryRequestSchema.safeParse({
    ...entryInput(form),
    id,
    measuredAtLocal: form.measuredAtLocal,
    timeZone,
  });
  if (!input.success) return null;
  return EntryMutationSchema.parse({
    mutationId,
    entityId: id,
    operation: 'create',
    baseVersion: null,
    payload: {
      data: {
        kind: 'blood_pressure',
        schemaVersion: 1,
        values: {
          systolicMmhg: input.data.systolicMmhg,
          diastolicMmhg: input.data.diastolicMmhg,
          pulseBpm: input.data.pulseBpm ?? null,
          arm: input.data.arm ?? null,
          posture: input.data.posture ?? null,
        },
      },
      measurementTime: {
        measuredAtLocal: input.data.measuredAtLocal,
        timeZone: input.data.timeZone,
      },
      note: input.data.note ?? null,
      measurementSessionId: null,
    },
  });
}

export function updateBloodPressureMutation(
  form: EntryFormValues,
  editing: BloodPressureEntry,
  editingTime: boolean,
  timeZone: string,
  measurementSessionId: string | null,
  mutationId: string,
): EntryMutation | null {
  const input = UpdateBloodPressureEntryRequestSchema.safeParse({
    ...entryInput(form),
    version: editing.version,
    ...(editingTime
      ? { measurementTime: { measuredAtLocal: form.measuredAtLocal, timeZone } }
      : {}),
  });
  if (!input.success) return null;
  return EntryMutationSchema.parse({
    mutationId,
    entityId: editing.id,
    operation: 'update',
    baseVersion: input.data.version,
    payload: {
      data: {
        kind: 'blood_pressure',
        schemaVersion: 1,
        values: {
          systolicMmhg: input.data.systolicMmhg,
          diastolicMmhg: input.data.diastolicMmhg,
          pulseBpm: input.data.pulseBpm ?? null,
          arm: input.data.arm ?? null,
          posture: input.data.posture ?? null,
        },
      },
      ...(input.data.measurementTime ? { measurementTime: input.data.measurementTime } : {}),
      note: input.data.note ?? null,
      measurementSessionId,
    },
  });
}

/** The generic form of a BP entry; the session link is not part of the BP wire shape. */
export function genericBloodPressureEntry(
  entry: BloodPressureEntry,
  measurementSessionId: string | null,
): GenericEntry {
  return {
    id: entry.id,
    trackerId: entry.trackerId,
    data: {
      kind: 'blood_pressure',
      schemaVersion: 1,
      values: {
        systolicMmhg: entry.systolicMmhg,
        diastolicMmhg: entry.diastolicMmhg,
        pulseBpm: entry.pulseBpm,
        arm: entry.arm,
        posture: entry.posture,
      },
    },
    occurredAt: entry.occurredAt,
    originalTimezone: entry.originalTimezone,
    originalUtcOffsetMinutes: entry.originalUtcOffsetMinutes,
    note: entry.note,
    measurementSessionId,
    version: entry.version,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

/** Messages shared by every kind; `notReady` to `invalidValues` name blood pressure. */
export const BLOOD_PRESSURE_MESSAGES: KindMessages = {
  notReady: 'diary.bloodPressure.notReady',
  trackerNotInitialized: 'diary.bloodPressure.notInitialized',
  setupFailed: 'diary.bloodPressure.setupFailed',
  setupUnreachable: 'diary.bloodPressure.setupUnreachable',
  invalidValues: 'diary.bloodPressure.invalidValues',
  locked: 'diary.mutation.locked',
  versionConflictProblem: 'diary.mutation.versionConflict',
  needsReview: 'diary.mutation.needsReview',
  saved: 'diary.mutation.saved',
  createSessionExpired: 'diary.mutation.createSessionExpired',
  createFailed: 'diary.mutation.createFailed',
  createUncertain: 'diary.mutation.createUncertain',
  createUncertainNetwork: 'diary.mutation.createUncertainNetwork',
  updated: 'diary.mutation.updated',
  updateConflict: 'diary.mutation.updateConflict',
  updateSessionExpired: 'diary.mutation.updateSessionExpired',
  updateFailed: 'diary.mutation.updateFailed',
  updateUnverified: 'diary.mutation.updateUnverified',
  updateUncertain: 'diary.mutation.updateUncertain',
  noPendingSave: 'diary.mutation.noPendingSave',
  checkFailed: 'diary.mutation.checkFailed',
  checkUnverified: 'diary.mutation.checkUnverified',
  checkUnreachable: 'diary.mutation.checkUnreachable',
  reconciledEdit: 'diary.mutation.reconciledEdit',
  reconciledNew: 'diary.mutation.reconciledNew',
  deleted: 'diary.mutation.deleted',
  deleteConflict: 'diary.mutation.deleteConflict',
  deleteFailed: 'diary.mutation.deleteFailed',
  deleteUncertain: 'diary.mutation.deleteUncertain',
};
export const bloodPressureAdapter: KindAdapter<EntryFormValues> = {
  kind: 'blood_pressure',
  messages: BLOOD_PRESSURE_MESSAGES,
  emptyForm: () => EMPTY_FORM,
  formForEntry: (entry, timeZone) => formForEntry(bloodPressureEntry(entry), timeZone),
  isDirty: (form, editing, editingTime, timeZone) =>
    isFormDirty(form, editing && bloodPressureEntry(editing), editingTime, timeZone),
  boundarySignature: (form) =>
    hasStorageBoundary([
      form.systolicMmhg,
      form.diastolicMmhg,
      ...(form.pulseBpm ? [form.pulseBpm] : []),
    ])
      ? `${form.systolicMmhg}|${form.diastolicMmhg}|${form.pulseBpm}`
      : null,
  resetsBoundaryConfirmation: (field) =>
    field === 'systolicMmhg' || field === 'diastolicMmhg' || field === 'pulseBpm',
  createMutation: (form, entityId, mutationId, timeZone) =>
    createBloodPressureMutation(form, entityId, timeZone, mutationId),
  updateMutation: (form, editing, editingTime, timeZone, measurementSessionId, mutationId) =>
    updateBloodPressureMutation(
      form,
      bloodPressureEntry(editing),
      editingTime,
      timeZone,
      measurementSessionId,
      mutationId,
    ),
};
