'use client';

import {
  API_V1_PATHS,
  BloodPressureEntrySchema,
  CreateBloodPressureEntryRequestSchema,
  DeleteBloodPressureEntryRequestSchema,
  EntryListResponseSchema,
  ProblemSchema,
  UpdateBloodPressureEntryRequestSchema,
  VersionConflictResponseSchema,
  type BloodPressureEntry,
} from '@ownhealth/contracts';
import { formatLocalDateTime } from '@ownhealth/domain';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';

import { useDisplay } from '../shell/display-provider';
import { useConfirm } from '../ui/confirm-dialog';

export interface EntryFormValues {
  readonly measuredAtLocal: string;
  readonly systolicMmhg: string;
  readonly diastolicMmhg: string;
  readonly pulseBpm: string;
  readonly note: string;
  readonly arm: string;
  readonly posture: string;
}

export type CreateReconciliation =
  { readonly kind: 'saved'; readonly entry: BloodPressureEntry } | { readonly kind: 'unavailable' };

/**
 * Page-level feedback for outcomes that happen while the entry sheet is
 * closed (a completed save, a deletion). Errors inside the sheet stay there.
 */
export interface DiaryNotice {
  readonly tone: 'success' | 'error';
  readonly message: string;
  /** Offer to load the current version after a delete version conflict. */
  readonly offerCurrentVersion?: boolean;
}

/** Why the reading list could not be loaded. Never shown as an empty list. */
export interface HistoryError {
  readonly message: string;
  readonly sessionExpired: boolean;
}

const EMPTY_FORM: EntryFormValues = {
  measuredAtLocal: '',
  systolicMmhg: '',
  diastolicMmhg: '',
  pulseBpm: '',
  note: '',
  arm: '',
  posture: '',
};

function formForEntry(entry: BloodPressureEntry, timeZone: string): EntryFormValues {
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

function isFormDirty(
  form: EntryFormValues,
  editing: BloodPressureEntry | null,
  editingTime: boolean,
  timeZone: string | null,
): boolean {
  if (!editing) {
    // A new reading starts at "now", so its time alone is not unsaved work.
    return (
      form.systolicMmhg !== '' ||
      form.diastolicMmhg !== '' ||
      form.pulseBpm !== '' ||
      form.note !== '' ||
      form.arm !== '' ||
      form.posture !== ''
    );
  }
  if (!timeZone) {
    return true;
  }
  const saved = formForEntry(editing, timeZone);
  return (Object.keys(saved) as (keyof EntryFormValues)[]).some(
    (field) => (field !== 'measuredAtLocal' || editingTime) && form[field] !== saved[field],
  );
}

/** "128/82 mmHg, pulse 70 bpm" — how a reading is named in confirmations. */
export function readingValuesText(entry: BloodPressureEntry): string {
  return `${String(entry.systolicMmhg)}/${String(entry.diastolicMmhg)} mmHg${
    entry.pulseBpm === null ? '' : `, pulse ${String(entry.pulseBpm)} bpm`
  }`;
}

export function entryDateTime(entry: BloodPressureEntry, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(entry.occurredAt));
}

function problemMessage(value: unknown): string | null {
  const parsed = ProblemSchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }
  switch (parsed.data.code) {
    case 'ambiguous_local_time':
      return 'That local time occurs twice when clocks change. Choose a different time.';
    case 'nonexistent_local_time':
      return 'That local time did not occur when clocks changed. Choose a different time.';
    case 'invalid_time_zone':
      return 'The browser time zone could not be used. Please try again.';
    case 'tracker_not_initialized':
      return 'The blood-pressure tracker is not ready yet. Retry setup.';
    case 'unauthenticated':
      return 'Your session expired. The entered values are still here; sign in again and retry.';
    case 'version_conflict':
      return 'This reading changed in another session. Your proposed edit is preserved below.';
    case 'entry_id_conflict':
      return 'The save outcome needs review. Check the saved reading before continuing.';
    case 'date_range_too_large':
      return 'The selected date range is too large.';
    default:
      return parsed.data.message;
  }
}

function hasStorageBoundary(values: readonly string[]): boolean {
  return values.some((value) => value === '1' || value === '999');
}

export function isSessionExpiredMessage(message: string): boolean {
  return message.startsWith('Your session expired');
}

interface DiaryContextValue {
  readonly timeZone: string | null;
  readonly trackerReady: boolean;
  readonly initializing: boolean;
  readonly dashboardRefreshVersion: number;

  readonly form: EntryFormValues;
  readonly editing: BloodPressureEntry | null;
  readonly editingTime: boolean;
  readonly conflictCurrent: BloodPressureEntry | null;
  readonly operationId: string | null;
  readonly createConflict: boolean;
  readonly reconciliation: CreateReconciliation | null;
  readonly saving: boolean;
  readonly reconciling: boolean;
  readonly formLocked: boolean;
  readonly error: string | null;
  readonly success: string | null;

  readonly entries: readonly BloodPressureEntry[];
  readonly nextCursor: string | null;
  readonly loadingEntries: boolean;
  readonly historyError: HistoryError | null;

  readonly sheetOpen: boolean;
  readonly notice: DiaryNotice | null;

  readonly initializeTracker: () => Promise<void>;
  readonly loadEntries: (cursor?: string | null, replace?: boolean) => Promise<void>;
  /** Repeats the last reading-list request that failed (first page or "Load more"). */
  readonly retryHistory: () => Promise<void>;
  readonly updateForm: (field: keyof EntryFormValues, value: string) => void;
  readonly setEditingTime: (value: boolean) => void;
  readonly submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  readonly checkSavedReading: () => Promise<void>;
  readonly editReconciledReading: () => void;
  readonly startNewReading: () => void;
  /** Opens the reading for editing; asks first if that would discard unsaved values. */
  readonly beginEdit: (entry: BloodPressureEntry) => Promise<void>;
  /** Leaves edit mode; asks first if the edit has unsaved changes. Resolves whether it left. */
  readonly cancelEdit: () => Promise<boolean>;
  /** Deletes after confirmation. Resolves whether the reading was deleted. */
  readonly deleteEntry: (entry: BloodPressureEntry) => Promise<boolean>;
  readonly loadCurrentVersion: () => Promise<void>;
  readonly openSheet: () => void;
  readonly closeSheet: () => void;
  readonly dismissNotice: () => void;
}

const DiaryContext = createContext<DiaryContextValue | null>(null);

export function useDiary(): DiaryContextValue {
  const value = useContext(DiaryContext);
  if (!value) {
    throw new Error('useDiary must be used inside <DiaryProvider>.');
  }
  return value;
}

/**
 * Client state of the blood-pressure diary, shared by the app shell, the
 * entry sheet, the dashboard and the history page. It lives in the
 * authenticated layout, so an unsaved draft or a pending (locked) save
 * survives navigation between pages and closing the sheet. The listed
 * entries are those of the active date range of `DisplayProvider`.
 */
export function DiaryProvider({ children }: { readonly children: ReactNode }) {
  const { timeZone, range } = useDisplay();
  const confirm = useConfirm();
  const entriesRequest = useRef(0);
  const lastEntriesRequest = useRef<{ cursor: string | null; replace: boolean }>({
    cursor: null,
    replace: true,
  });
  const [form, setForm] = useState<EntryFormValues>(EMPTY_FORM);
  const [trackerReady, setTrackerReady] = useState(false);
  const [dashboardRefreshVersion, setDashboardRefreshVersion] = useState(0);
  const [initializing, setInitializing] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [entries, setEntries] = useState<readonly BloodPressureEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [editing, setEditing] = useState<BloodPressureEntry | null>(null);
  const [editingTime, setEditingTime] = useState(false);
  const [conflictCurrent, setConflictCurrent] = useState<BloodPressureEntry | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [createConflict, setCreateConflict] = useState(false);
  const [reconciliation, setReconciliation] = useState<CreateReconciliation | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [confirmedBoundary, setConfirmedBoundary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<HistoryError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [notice, setNotice] = useState<DiaryNotice | null>(null);

  const loadEntries = useCallback(
    async (cursor: string | null = null, replace = true): Promise<void> => {
      if (!timeZone || !range) {
        return;
      }
      // Only the newest request may change the list (the range can change mid-flight).
      const request = ++entriesRequest.current;
      const isCurrent = () => request === entriesRequest.current;
      lastEntriesRequest.current = { cursor, replace };
      setLoadingEntries(true);
      setHistoryError(null);
      // A failed first page must not leave rows of a previous range on screen; a failed
      // "Load more" keeps the pages that did load.
      const failHistory = (failure: HistoryError) => {
        setHistoryError(failure);
        if (replace) {
          setEntries([]);
          setNextCursor(null);
        }
      };
      const query = new URLSearchParams({
        timeZone,
        fromDate: range.fromDate,
        throughDate: range.throughDate,
        limit: '20',
      });
      if (cursor) {
        query.set('cursor', cursor);
      }
      try {
        const response = await fetch(`${API_V1_PATHS.entries}?${query.toString()}`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!isCurrent()) {
          return;
        }
        if (!response.ok) {
          const body: unknown = await response.json().catch(() => null);
          const problem = ProblemSchema.safeParse(body);
          if (
            response.status === 401 ||
            (problem.success && problem.data.code === 'unauthenticated')
          ) {
            failHistory({
              message: 'Your session expired. Sign in again in a new tab, then retry.',
              sessionExpired: true,
            });
            return;
          }
          failHistory({
            message: problemMessage(body) ?? 'History could not be loaded. Retry.',
            sessionExpired: false,
          });
          return;
        }
        const result = EntryListResponseSchema.safeParse(await response.json());
        if (!isCurrent()) {
          return;
        }
        if (!result.success) {
          failHistory({
            message: 'History could not be read because the server returned an invalid response.',
            sessionExpired: false,
          });
          return;
        }
        setEntries((current) =>
          replace ? result.data.entries : [...current, ...result.data.entries],
        );
        setNextCursor(result.data.nextCursor);
      } catch {
        if (isCurrent()) {
          failHistory({
            message: 'The server could not be reached. History is not shown as empty.',
            sessionExpired: false,
          });
        }
      } finally {
        if (isCurrent()) {
          setLoadingEntries(false);
        }
      }
    },
    [range, timeZone],
  );

  const initializeTracker = useCallback(async (): Promise<void> => {
    setInitializing(true);
    setError(null);
    try {
      const response = await fetch(API_V1_PATHS.bloodPressureTracker, {
        method: 'PUT',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        setError(problemMessage(body) ?? 'Blood-pressure setup failed. Retry.');
        return;
      }
      setTrackerReady(true);
    } catch {
      setError('The server could not be reached. Retry blood-pressure setup.');
    } finally {
      setInitializing(false);
    }
  }, []);

  // The entry form starts at "now" once the display time zone is known.
  useEffect(() => {
    if (!timeZone) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      setForm((current) =>
        current.measuredAtLocal
          ? current
          : {
              ...current,
              measuredAtLocal: formatLocalDateTime(new Date().toISOString(), timeZone),
            },
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, [timeZone]);

  useEffect(() => {
    if (!timeZone) {
      return;
    }
    const frame = window.requestAnimationFrame(() => void initializeTracker());
    return () => window.cancelAnimationFrame(frame);
  }, [initializeTracker, timeZone]);

  // A new range replaces the list: readings of the previous range never show under it.
  useEffect(() => {
    if (!trackerReady || !range) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      setEntries([]);
      setNextCursor(null);
      void loadEntries();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loadEntries, range, trackerReady]);

  function updateForm(field: keyof EntryFormValues, value: string): void {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
    setSuccess(null);
    if (field === 'systolicMmhg' || field === 'diastolicMmhg' || field === 'pulseBpm') {
      setConfirmedBoundary(null);
    }
  }

  // A completed save closes the sheet; its confirmation moves to the page.
  function completeSave(message: string): void {
    setSuccess(null);
    setSheetOpen(false);
    setNotice({ tone: 'success', message });
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!trackerReady || !timeZone) {
      setError('Blood-pressure setup is still in progress.');
      return;
    }

    const boundarySignature = `${form.systolicMmhg}|${form.diastolicMmhg}|${form.pulseBpm}`;
    if (
      hasStorageBoundary([
        form.systolicMmhg,
        form.diastolicMmhg,
        ...(form.pulseBpm ? [form.pulseBpm] : []),
      ]) &&
      confirmedBoundary !== boundarySignature
    ) {
      const confirmed = await confirm({
        title: 'Save a value at the storage limit?',
        body: (
          <>
            <p>
              One value is exactly at the database storage boundary (1 or 999). This is not a
              clinical warning.
            </p>
            <p>Save the values exactly as entered?</p>
          </>
        ),
        confirmLabel: 'Save exactly as entered',
        cancelLabel: 'Review values',
      });
      if (!confirmed) {
        return;
      }
      setConfirmedBoundary(boundarySignature);
    }

    const commonValues = {
      systolicMmhg: Number(form.systolicMmhg),
      diastolicMmhg: Number(form.diastolicMmhg),
      pulseBpm: form.pulseBpm ? Number(form.pulseBpm) : null,
      note: form.note || null,
      arm: form.arm || null,
      posture: form.posture || null,
    };
    if (editing) {
      const input = UpdateBloodPressureEntryRequestSchema.safeParse({
        ...commonValues,
        version: editing.version,
        ...(editingTime
          ? { measurementTime: { measuredAtLocal: form.measuredAtLocal, timeZone } }
          : {}),
      });
      if (!input.success) {
        setError('Enter whole-number blood-pressure values within the storage limits.');
        return;
      }
      setSaving(true);
      try {
        const response = await fetch(`${API_V1_PATHS.entries}/${editing.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(input.data),
        });
        const body: unknown = await response.json().catch(() => null);
        if (response.status === 409) {
          const conflict = VersionConflictResponseSchema.safeParse(body);
          if (conflict.success) {
            setConflictCurrent(conflict.data.current);
            setError('This reading changed in another session. Your proposed edit is preserved.');
          } else {
            setError('This reading changed in another session. Your proposed edit is preserved.');
          }
          return;
        }
        if (!response.ok) {
          setError(
            problemMessage(body) ??
              (response.status === 401
                ? 'Your session expired. The proposed edit is still here.'
                : 'The reading was not updated. Your proposed edit is still here.'),
          );
          return;
        }
        const updated = BloodPressureEntrySchema.safeParse(body);
        if (!updated.success) {
          setError('The server response could not be verified. Reload history before continuing.');
          return;
        }
        completeSave('Reading updated.');
        setDashboardRefreshVersion((current) => current + 1);
        setEditing(null);
        setEditingTime(false);
        setConflictCurrent(null);
        setForm({
          ...EMPTY_FORM,
          measuredAtLocal: formatLocalDateTime(new Date().toISOString(), timeZone),
        });
        await loadEntries();
      } catch {
        setError('The update outcome is uncertain. Your proposed edit is preserved; retry safely.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const id = operationId ?? globalThis.crypto.randomUUID();
    const input = CreateBloodPressureEntryRequestSchema.safeParse({
      ...commonValues,
      id,
      measuredAtLocal: form.measuredAtLocal,
      timeZone,
    });
    if (!input.success) {
      setError('Enter whole-number blood-pressure values within the storage limits.');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(API_V1_PATHS.entries, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify(input.data),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const parsedProblem = ProblemSchema.safeParse(body);
        const idConflict = parsedProblem.success && parsedProblem.data.code === 'entry_id_conflict';
        if (operationId !== null || response.status >= 500 || idConflict) {
          setOperationId(id);
        } else {
          setOperationId(null);
        }
        if (idConflict) {
          setCreateConflict(true);
          setReconciliation(null);
        }
        setError(
          problemMessage(body) ??
            (response.status === 401
              ? 'Your session expired. The entered values are still here.'
              : 'The reading was not saved. Your entered values are still here.'),
        );
        return;
      }
      const created = BloodPressureEntrySchema.safeParse(body);
      if (!created.success) {
        setOperationId(id);
        setError('The save outcome is uncertain. Retry with the unchanged values.');
        return;
      }
      setOperationId(null);
      setCreateConflict(false);
      setReconciliation(null);
      setForm({
        ...EMPTY_FORM,
        measuredAtLocal: formatLocalDateTime(new Date().toISOString(), timeZone),
      });
      setDashboardRefreshVersion((current) => current + 1);
      completeSave('Reading saved.');
      await loadEntries();
    } catch {
      setOperationId(id);
      setError(
        'The save outcome is uncertain. Retry with the unchanged values to avoid duplicates.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function checkSavedReading(): Promise<void> {
    if (!operationId) {
      setError('There is no pending save to reconcile.');
      return;
    }

    setReconciling(true);
    setReconciliation(null);
    try {
      const response = await fetch(`${API_V1_PATHS.entries}/${operationId}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 404) {
        setReconciliation({ kind: 'unavailable' });
        setError(null);
        return;
      }
      if (!response.ok) {
        setError(problemMessage(body) ?? 'The saved reading could not be checked. Retry.');
        return;
      }
      const saved = BloodPressureEntrySchema.safeParse(body);
      if (!saved.success || saved.data.id !== operationId) {
        setError('The saved reading could not be verified. Retry.');
        return;
      }
      setReconciliation({ kind: 'saved', entry: saved.data });
      setError(null);
    } catch {
      setError('The server could not be reached. The pending save is still locked.');
    } finally {
      setReconciling(false);
    }
  }

  function editReconciledReading(): void {
    if (reconciliation?.kind !== 'saved') {
      return;
    }
    setEditing(reconciliation.entry);
    setEditingTime(false);
    setOperationId(null);
    setCreateConflict(false);
    setReconciliation(null);
    setError(null);
    setSuccess(
      'Saved reading loaded for editing. Your entered values remain; its measurement time is unchanged unless you correct it.',
    );
  }

  function startNewReading(): void {
    if (!reconciliation) {
      return;
    }
    setOperationId(null);
    setCreateConflict(false);
    setReconciliation(null);
    setError(null);
    setSuccess('No new reading has been saved. Review the retained values before saving.');
  }

  /** Asks before replacing unsaved form values; true when there is nothing to lose. */
  async function confirmDiscard(reason: string): Promise<boolean> {
    if (!isFormDirty(form, editing, editingTime, timeZone)) {
      return true;
    }
    return confirm({
      title: editing ? 'Discard your unsaved changes?' : 'Discard the unsaved reading?',
      body: (
        <p>
          {editing && timeZone
            ? `Your changes to the reading from ${entryDateTime(editing, timeZone)} have not been saved.`
            : 'The values you entered for a new reading have not been saved.'}{' '}
          {reason}
        </p>
      ),
      confirmLabel: 'Discard values',
      cancelLabel: 'Keep values',
      destructive: true,
    });
  }

  async function beginEdit(entry: BloodPressureEntry): Promise<void> {
    if (!timeZone) {
      return;
    }
    if (!(await confirmDiscard('Editing this reading replaces them.'))) {
      return;
    }
    setEditing(entry);
    setEditingTime(false);
    setConflictCurrent(null);
    setForm(formForEntry(entry, timeZone));
    setError(null);
    setSuccess(null);
    setNotice(null);
    setSheetOpen(true);
  }

  async function cancelEdit(): Promise<boolean> {
    if (!(await confirmDiscard('Cancelling the edit discards them.'))) {
      return false;
    }
    setEditing(null);
    setEditingTime(false);
    setConflictCurrent(null);
    setForm({
      ...EMPTY_FORM,
      measuredAtLocal: timeZone ? formatLocalDateTime(new Date().toISOString(), timeZone) : '',
    });
    setError(null);
    return true;
  }

  async function deleteEntry(entry: BloodPressureEntry): Promise<boolean> {
    const confirmed = await confirm({
      title: 'Delete this reading?',
      body: (
        <>
          <p>
            {readingValuesText(entry)}
            {timeZone ? `, measured ${entryDateTime(entry, timeZone)}` : ''}.
          </p>
          <p>Deleting cannot be undone.</p>
        </>
      ),
      confirmLabel: 'Delete reading',
      cancelLabel: 'Keep reading',
      destructive: true,
    });
    if (!confirmed) {
      return false;
    }
    setNotice(null);
    setSaving(true);
    try {
      const response = await fetch(`${API_V1_PATHS.entries}/${entry.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify(
          DeleteBloodPressureEntryRequestSchema.parse({ version: entry.version }),
        ),
      });
      const body: unknown =
        response.status === 204 ? null : await response.json().catch(() => null);
      if (response.status === 409) {
        const conflict = VersionConflictResponseSchema.safeParse(body);
        if (conflict.success) {
          setConflictCurrent(conflict.data.current);
          setNotice({
            tone: 'error',
            message:
              'This reading changed in another session. Load its current version before retrying.',
            offerCurrentVersion: true,
          });
          return false;
        }
      }
      if (!response.ok) {
        setNotice({
          tone: 'error',
          message: problemMessage(body) ?? 'The reading was not deleted. Retry.',
        });
        return false;
      }
      if (editing?.id === entry.id) {
        setEditing(null);
        setEditingTime(false);
        setForm({
          ...EMPTY_FORM,
          measuredAtLocal: timeZone ? formatLocalDateTime(new Date().toISOString(), timeZone) : '',
        });
      }
      setDashboardRefreshVersion((current) => current + 1);
      setNotice({ tone: 'success', message: 'Reading deleted.' });
      await loadEntries();
      return true;
    } catch {
      setNotice({
        tone: 'error',
        message:
          'The delete outcome is uncertain. Retry the same version; deletion is safe to repeat.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function loadCurrentVersion(): Promise<void> {
    if (!conflictCurrent || !timeZone) {
      return;
    }
    // Inside an edit conflict this is the explicit resolution of that conflict; elsewhere
    // (after a delete conflict) it must not silently replace an unrelated draft.
    if (
      editing?.id !== conflictCurrent.id &&
      !(await confirmDiscard('Loading the saved version replaces them.'))
    ) {
      return;
    }
    setEditing(conflictCurrent);
    setEditingTime(false);
    setForm(formForEntry(conflictCurrent, timeZone));
    setConflictCurrent(null);
    setError(null);
    setNotice(null);
    setSheetOpen(true);
  }

  const formLocked = saving || reconciling || operationId !== null;

  const value: DiaryContextValue = {
    timeZone,
    trackerReady,
    initializing,
    dashboardRefreshVersion,
    form,
    editing,
    editingTime,
    conflictCurrent,
    operationId,
    createConflict,
    reconciliation,
    saving,
    reconciling,
    formLocked,
    error,
    success,
    entries,
    nextCursor,
    loadingEntries,
    historyError,
    sheetOpen,
    notice,
    initializeTracker,
    loadEntries,
    retryHistory: () =>
      loadEntries(lastEntriesRequest.current.cursor, lastEntriesRequest.current.replace),
    updateForm,
    setEditingTime,
    submit,
    checkSavedReading,
    editReconciledReading,
    startNewReading,
    beginEdit,
    cancelEdit,
    deleteEntry,
    loadCurrentVersion,
    openSheet: () => {
      setNotice(null);
      setSheetOpen(true);
    },
    closeSheet: () => setSheetOpen(false),
    dismissNotice: () => setNotice(null),
  };

  return <DiaryContext.Provider value={value}>{children}</DiaryContext.Provider>;
}
