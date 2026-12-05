import {
  CreateBloodPressureEntryRequestSchema,
  EntryMutationSchema,
  UpdateBloodPressureEntryRequestSchema,
  type BloodPressureEntry,
  type EntryMutation,
  type GenericEntry,
} from '@ownhealth/contracts';
import { formatLocalDateTime } from '@ownhealth/domain';

import type { KindAdapter, KindMessages } from './diary-machine';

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

export function readingValuesText(entry: BloodPressureEntry): string {
  return `${String(entry.systolicMmhg)}/${String(entry.diastolicMmhg)} mmHg${
    entry.pulseBpm === null ? '' : `, pulse ${String(entry.pulseBpm)} bpm`
  }`;
}

export function hasStorageBoundary(values: readonly string[]): boolean {
  return values.some((value) => value === '1' || value === '999');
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

export const BLOOD_PRESSURE_MESSAGES: KindMessages = {
  notReady: 'Blood-pressure setup is still in progress.',
  trackerNotInitialized: 'The blood-pressure tracker is not ready yet. Retry setup.',
  setupFailed: 'Blood-pressure setup failed. Retry.',
  setupUnreachable: 'The server could not be reached. Retry blood-pressure setup.',
  invalidValues: 'Enter whole-number blood-pressure values within the storage limits.',
  locked: 'Another mutation for this reading is pending. Resolve it before continuing.',
  versionConflictProblem:
    'This reading changed in another session. Your proposed edit is preserved below.',
  needsReview: 'The save outcome needs review. Check the saved reading before continuing.',
  saved: 'Reading saved.',
  createSessionExpired: 'Your session expired. The entered values are still here.',
  createFailed: 'The reading was not saved. Your entered values are still here.',
  createUncertain: 'The save outcome is uncertain. Retry with the unchanged values.',
  createUncertainNetwork:
    'The save outcome is uncertain. Retry with the unchanged values to avoid duplicates.',
  updated: 'Reading updated.',
  updateConflict: 'This reading changed in another session. Your proposed edit is preserved.',
  updateSessionExpired: 'Your session expired. The proposed edit is still here.',
  updateFailed: 'The reading was not updated. Your proposed edit is still here.',
  updateUnverified: 'The server response could not be verified. Reload history before continuing.',
  updateUncertain:
    'The update outcome is uncertain. Your proposed edit is preserved; retry safely.',
  noPendingSave: 'There is no pending save to reconcile.',
  checkFailed: 'The saved reading could not be checked. Retry.',
  checkUnverified: 'The saved reading could not be verified. Retry.',
  checkUnreachable: 'The server could not be reached. The pending save is still locked.',
  reconciledEdit:
    'Saved reading loaded for editing. Your entered values remain; its measurement time is unchanged unless you correct it.',
  reconciledNew: 'No new reading has been saved. Review the retained values before saving.',
  deleted: 'Reading deleted.',
  deleteConflict:
    'This reading changed in another session. Load its current version before retrying.',
  deleteFailed: 'The reading was not deleted. Retry.',
  deleteUncertain:
    'The delete outcome is uncertain. Retry the same version; deletion is safe to repeat.',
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
  valuesText: (entry) => readingValuesText(bloodPressureEntry(entry)),
};
