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
import { DEFAULT_UI_TIME_ZONE, formatLocalDateTime } from '@ownhealth/domain';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { BloodPressureDashboard } from './blood-pressure-dashboard';

interface EntryForm {
  readonly measuredAtLocal: string;
  readonly systolicMmhg: string;
  readonly diastolicMmhg: string;
  readonly pulseBpm: string;
  readonly note: string;
  readonly arm: string;
  readonly posture: string;
}

type CreateReconciliation =
  { readonly kind: 'saved'; readonly entry: BloodPressureEntry } | { readonly kind: 'unavailable' };

const EMPTY_FORM: EntryForm = {
  measuredAtLocal: '',
  systolicMmhg: '',
  diastolicMmhg: '',
  pulseBpm: '',
  note: '',
  arm: '',
  posture: '',
};

function browserTimeZone(): string {
  const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return resolved || DEFAULT_UI_TIME_ZONE;
}

function formForEntry(entry: BloodPressureEntry, timeZone: string): EntryForm {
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

function entryDateTime(entry: BloodPressureEntry, timeZone: string): string {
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

export function BloodPressureDiary() {
  const [timeZone, setTimeZone] = useState<string | null>(null);
  const [form, setForm] = useState<EntryForm>(EMPTY_FORM);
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
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadEntries = useCallback(
    async (cursor: string | null = null, replace = true): Promise<void> => {
      if (!timeZone) {
        return;
      }
      setLoadingEntries(true);
      setHistoryError(null);
      const query = new URLSearchParams({ timeZone, limit: '20' });
      if (cursor) {
        query.set('cursor', cursor);
      }
      try {
        const response = await fetch(`${API_V1_PATHS.entries}?${query.toString()}`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!response.ok) {
          const body: unknown = await response.json().catch(() => null);
          setHistoryError(
            problemMessage(body) ??
              (response.status === 401
                ? 'Your session expired. Sign in again to reload history.'
                : 'History could not be loaded. Retry.'),
          );
          return;
        }
        const result = EntryListResponseSchema.safeParse(await response.json());
        if (!result.success) {
          setHistoryError(
            'History could not be read because the server returned an invalid response.',
          );
          return;
        }
        setEntries((current) =>
          replace ? result.data.entries : [...current, ...result.data.entries],
        );
        setNextCursor(result.data.nextCursor);
      } catch {
        setHistoryError('The server could not be reached. History is not shown as empty.');
      } finally {
        setLoadingEntries(false);
      }
    },
    [timeZone],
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
      await loadEntries();
    } catch {
      setError('The server could not be reached. Retry blood-pressure setup.');
    } finally {
      setInitializing(false);
    }
  }, [loadEntries]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const zone = browserTimeZone();
      setTimeZone(zone);
      setForm((current) => ({
        ...current,
        measuredAtLocal: formatLocalDateTime(new Date().toISOString(), zone),
      }));
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!timeZone) {
      return;
    }
    const frame = window.requestAnimationFrame(() => void initializeTracker());
    return () => window.cancelAnimationFrame(frame);
  }, [initializeTracker, timeZone]);

  function updateForm(field: keyof EntryForm, value: string): void {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
    setSuccess(null);
    if (field === 'systolicMmhg' || field === 'diastolicMmhg' || field === 'pulseBpm') {
      setConfirmedBoundary(null);
    }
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
      const confirmed = window.confirm(
        'One value is exactly at the database storage boundary. This is not a clinical warning. Save the values exactly as entered?',
      );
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
        setSuccess('Reading updated.');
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
      setSuccess('Reading saved.');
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

  function beginEdit(entry: BloodPressureEntry): void {
    if (!timeZone) {
      return;
    }
    setEditing(entry);
    setEditingTime(false);
    setConflictCurrent(null);
    setForm(formForEntry(entry, timeZone));
    setError(null);
    setSuccess(null);
  }

  async function deleteEntry(entry: BloodPressureEntry): Promise<void> {
    if (!window.confirm('Delete this reading? This cannot be undone.')) {
      return;
    }
    setError(null);
    setSuccess(null);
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
          setError(
            'This reading changed in another session. Load its current version before retrying.',
          );
          return;
        }
      }
      if (!response.ok) {
        setError(problemMessage(body) ?? 'The reading was not deleted. Retry.');
        return;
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
      setSuccess('Reading deleted.');
      await loadEntries();
    } catch {
      setError(
        'The delete outcome is uncertain. Retry the same version; deletion is safe to repeat.',
      );
    } finally {
      setSaving(false);
    }
  }

  function useCurrentVersion(): void {
    if (!conflictCurrent || !timeZone) {
      return;
    }
    setEditing(conflictCurrent);
    setEditingTime(false);
    setForm(formForEntry(conflictCurrent, timeZone));
    setConflictCurrent(null);
    setError(null);
  }

  const formLocked = saving || reconciling || operationId !== null;

  return (
    <main className="diary-layout">
      <section className="card diary-card" aria-labelledby="entry-heading">
        <div className="section-heading">
          <div>
            <h2 id="entry-heading">{editing ? 'Edit reading' : 'Add a blood-pressure reading'}</h2>
            <p className="muted">Your health. Your data. Measurements are saved as entered.</p>
          </div>
        </div>

        {initializing ? <p role="status">Preparing your blood-pressure tracker…</p> : null}
        {!trackerReady && !initializing ? (
          <div>
            <p className="error" role="alert">
              {error ?? 'Blood-pressure setup is not ready.'}
            </p>
            <button className="button" type="button" onClick={() => void initializeTracker()}>
              Retry setup
            </button>
          </div>
        ) : null}

        {trackerReady ? (
          <form onSubmit={(event) => void submit(event)} noValidate>
            <div className="measurement-grid">
              <div className="field">
                <label htmlFor="systolic">Systolic (mmHg)</label>
                <input
                  id="systolic"
                  name="systolicMmhg"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="999"
                  step="1"
                  required
                  value={form.systolicMmhg}
                  disabled={formLocked}
                  onChange={(event) => updateForm('systolicMmhg', event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="diastolic">Diastolic (mmHg)</label>
                <input
                  id="diastolic"
                  name="diastolicMmhg"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="999"
                  step="1"
                  required
                  value={form.diastolicMmhg}
                  disabled={formLocked}
                  onChange={(event) => updateForm('diastolicMmhg', event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="pulse">Pulse (bpm, optional)</label>
                <input
                  id="pulse"
                  name="pulseBpm"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="999"
                  step="1"
                  value={form.pulseBpm}
                  disabled={formLocked}
                  onChange={(event) => updateForm('pulseBpm', event.target.value)}
                />
              </div>
            </div>

            {editing ? (
              <p>
                <label htmlFor="correct-measurement-time">
                  <input
                    id="correct-measurement-time"
                    type="checkbox"
                    checked={editingTime}
                    disabled={formLocked}
                    onChange={(event) => setEditingTime(event.target.checked)}
                  />{' '}
                  Correct measurement date and time
                </label>
              </p>
            ) : null}
            <div className="field">
              <label htmlFor="measuredAtLocal">Measurement date and time</label>
              <input
                id="measuredAtLocal"
                name="measuredAtLocal"
                type="datetime-local"
                step="1"
                required
                value={
                  editing && !editingTime && timeZone
                    ? formatLocalDateTime(editing.occurredAt, timeZone)
                    : form.measuredAtLocal
                }
                disabled={formLocked || !timeZone || (editing !== null && !editingTime)}
                onChange={(event) => updateForm('measuredAtLocal', event.target.value)}
              />
              <span className="muted">
                {timeZone
                  ? editing && !editingTime
                    ? `Displayed in ${timeZone}. The original measurement time and timezone are preserved.`
                    : `Times use your browser time zone: ${timeZone}`
                  : 'Detecting time zone…'}
              </span>
            </div>

            <div className="measurement-grid">
              <div className="field">
                <label htmlFor="arm">Arm (optional)</label>
                <select
                  id="arm"
                  value={form.arm}
                  disabled={formLocked}
                  onChange={(event) => updateForm('arm', event.target.value)}
                >
                  <option value="">Not recorded</option>
                  <option value="left">Left</option>
                  <option value="right">Right</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="posture">Posture (optional)</label>
                <select
                  id="posture"
                  value={form.posture}
                  disabled={formLocked}
                  onChange={(event) => updateForm('posture', event.target.value)}
                >
                  <option value="">Not recorded</option>
                  <option value="sitting">Sitting</option>
                  <option value="standing">Standing</option>
                  <option value="lying">Lying</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="note">Note (optional)</label>
              <textarea
                id="note"
                name="note"
                maxLength={4000}
                rows={3}
                value={form.note}
                disabled={formLocked}
                onChange={(event) => updateForm('note', event.target.value)}
              />
            </div>

            {error ? (
              <div className="error-block" role="alert">
                <p className="error">{error}</p>
                {error.startsWith('Your session expired') ? (
                  <a href="/login" target="_blank" rel="noreferrer">
                    Open sign in in a new tab
                  </a>
                ) : null}
                {conflictCurrent ? (
                  <div>
                    <p>
                      Current saved value: {conflictCurrent.systolicMmhg}/
                      {conflictCurrent.diastolicMmhg} mmHg, version {conflictCurrent.version}.
                    </p>
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={useCurrentVersion}
                    >
                      Load saved version
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {operationId ? (
              <p className="muted">
                Inputs are locked so a retry uses the same identifier and unchanged values.
              </p>
            ) : null}
            {createConflict ? (
              <div className="error-block">
                <p>
                  Check the saved reading and compare it with your entered values before deciding
                  whether they describe the same measurement.
                </p>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={saving || reconciling}
                  onClick={() => void checkSavedReading()}
                >
                  {reconciling ? 'Checking…' : 'Check saved reading'}
                </button>
                {reconciliation ? (
                  <div aria-live="polite">
                    {reconciliation.kind === 'saved' ? (
                      <>
                        <p>
                          Saved reading: {reconciliation.entry.systolicMmhg}/
                          {reconciliation.entry.diastolicMmhg} mmHg, version{' '}
                          {reconciliation.entry.version}.
                        </p>
                        <p>
                          {timeZone ? entryDateTime(reconciliation.entry, timeZone) : ''}; recorded
                          in {reconciliation.entry.originalTimezone} (UTC offset{' '}
                          {reconciliation.entry.originalUtcOffsetMinutes} min). Pulse:{' '}
                          {reconciliation.entry.pulseBpm ?? 'not recorded'}; arm:{' '}
                          {reconciliation.entry.arm ?? 'not recorded'}; posture:{' '}
                          {reconciliation.entry.posture ?? 'not recorded'}.
                        </p>
                        <p>Saved note: {reconciliation.entry.note ?? 'None'}</p>
                        <button
                          className="button button-secondary"
                          type="button"
                          disabled={saving || reconciling}
                          onClick={editReconciledReading}
                        >
                          Edit saved reading
                        </button>
                      </>
                    ) : (
                      <p>
                        No active saved reading is available for this identifier. It may have been
                        deleted or may not be accessible, so a previous save cannot be ruled out.
                      </p>
                    )}
                    <p>
                      Start a new reading only if these values describe a different measurement;
                      otherwise you could create a duplicate.
                    </p>
                    <button
                      className="button button-secondary"
                      type="button"
                      disabled={saving || reconciling}
                      onClick={startNewReading}
                    >
                      Start a new reading with these values
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {success ? (
              <p className="success" role="status">
                {success}
              </p>
            ) : null}

            <div className="form-actions">
              <button
                className="button"
                type="submit"
                disabled={saving || reconciling || !timeZone}
              >
                {saving
                  ? 'Saving…'
                  : operationId
                    ? 'Retry save'
                    : editing
                      ? 'Save changes'
                      : 'Save reading'}
              </button>
              {editing ? (
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditing(null);
                    setEditingTime(false);
                    setConflictCurrent(null);
                    setForm({
                      ...EMPTY_FORM,
                      measuredAtLocal: timeZone
                        ? formatLocalDateTime(new Date().toISOString(), timeZone)
                        : '',
                    });
                    setError(null);
                  }}
                >
                  Cancel edit
                </button>
              ) : null}
            </div>
          </form>
        ) : null}
      </section>
      <BloodPressureDashboard
        timeZone={timeZone}
        trackerReady={trackerReady}
        refreshVersion={dashboardRefreshVersion}
      />
      <section className="card history-card" aria-labelledby="history-heading">
        <div className="section-heading">
          <div>
            <h2 id="history-heading">Reading history</h2>
            <p className="muted">Newest measurement first. Each reading is kept individually.</p>
          </div>
          <button
            className="button button-secondary"
            type="button"
            disabled={loadingEntries || !trackerReady}
            onClick={() => void loadEntries()}
          >
            Refresh
          </button>
        </div>

        {loadingEntries && entries.length === 0 ? <p role="status">Loading readings…</p> : null}
        {historyError ? (
          <p className="error" role="alert">
            {historyError}
          </p>
        ) : null}
        {!historyError && !loadingEntries && entries.length === 0 && trackerReady ? (
          <p>No readings yet. Add your first reading above.</p>
        ) : null}
        {entries.length > 0 ? (
          <ol className="reading-list">
            {entries.map((entry) => (
              <li className="reading-item" key={entry.id}>
                <div className="reading-values">
                  <strong>
                    {entry.systolicMmhg}/{entry.diastolicMmhg} mmHg
                  </strong>
                  {entry.pulseBpm === null ? null : <span> · {entry.pulseBpm} bpm</span>}
                </div>
                <time dateTime={entry.occurredAt}>
                  {timeZone ? entryDateTime(entry, timeZone) : entry.occurredAt}
                </time>
                <p className="muted">
                  Recorded in {entry.originalTimezone} (UTC offset{' '}
                  {entry.originalUtcOffsetMinutes >= 0 ? '+' : ''}
                  {entry.originalUtcOffsetMinutes} min)
                  {entry.arm ? ` · ${entry.arm} arm` : ''}
                  {entry.posture ? ` · ${entry.posture}` : ''}
                </p>
                {entry.note ? <p className="reading-note">{entry.note}</p> : null}
                <div className="form-actions">
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={formLocked}
                    onClick={() => beginEdit(entry)}
                  >
                    Edit
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={formLocked}
                    onClick={() => void deleteEntry(entry)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ol>
        ) : null}
        {nextCursor ? (
          <button
            className="button button-secondary"
            type="button"
            disabled={loadingEntries}
            onClick={() => void loadEntries(nextCursor, false)}
          >
            {loadingEntries ? 'Loading…' : 'Load more'}
          </button>
        ) : null}
      </section>
    </main>
  );
}
