'use client';

import { formatLocalDateTime } from '@ownhealth/domain';
import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'use-intl';

import { entryDateTime, isSessionExpiredMessage, useDiary } from './diary-provider';
import { entrySummary } from './entry-summary';
import { useFormatters } from '../i18n/formatters';
import { useSettings } from '../settings/settings-provider';
import { useDisplay } from '../shell/display-provider';

/** The blood-pressure entry form. Behaviour lives in DiaryProvider. */
export function EntryForm({
  measurementFields,
  scalar = false,
}: {
  readonly measurementFields?: ReactNode;
  readonly scalar?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations();
  const fmt = useFormatters();
  const { settings } = useSettings();
  const { deviceTimeZone } = useDisplay();
  const {
    timeZone,
    form,
    genericEditing: editing,
    editingTime,
    genericConflictCurrent: conflictCurrent,
    operationId,
    createConflict,
    genericReconciliation: reconciliation,
    draftTracker,
    saving,
    reconciling,
    formLocked,
    error,
    success,
    updateForm,
    setEditingTime,
    submit,
    checkSavedReading,
    editReconciledReading,
    startNewReading,
    cancelEdit,
    closeSheet,
    loadCurrentVersion,
  } = useDiary();
  // New entries are recorded in this device's zone; corrections in the entry's own zone.
  const entryZone = editing ? editing.originalTimezone : deviceTimeZone;

  return (
    <form className="entry-form" onSubmit={(event) => void submit(event)} noValidate>
      {measurementFields ??
        ('systolicMmhg' in form ? (
          <fieldset className="measurement-grid">
            <legend className="visually-hidden">Measurement</legend>
            <div className="field">
              <label htmlFor="systolic">Systolic (mmHg)</label>
              <input
                id="systolic"
                name="systolicMmhg"
                data-autofocus
                className="input input-measurement"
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
                className="input input-measurement"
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
                className="input input-measurement"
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
          </fieldset>
        ) : null)}

      {editing ? (
        <label className="checkbox-field" htmlFor="correct-measurement-time">
          <input
            id="correct-measurement-time"
            type="checkbox"
            checked={editingTime}
            disabled={formLocked}
            onChange={(event) => setEditingTime(event.target.checked)}
          />
          <span>Correct measurement date and time</span>
        </label>
      ) : null}
      <div className="field">
        <label htmlFor="measuredAtLocal">Measurement date and time</label>
        <input
          id="measuredAtLocal"
          name="measuredAtLocal"
          className="input"
          type="datetime-local"
          step="1"
          required
          aria-describedby="measuredAtLocal-zone"
          value={
            editing && !editingTime
              ? formatLocalDateTime(editing.occurredAt, editing.originalTimezone)
              : form.measuredAtLocal
          }
          disabled={formLocked || !entryZone || (editing !== null && !editingTime)}
          onChange={(event) => updateForm('measuredAtLocal', event.target.value)}
        />
        <span className="field-hint" id="measuredAtLocal-zone" data-testid="entry-time-zone">
          {editing
            ? `Time in ${editing.originalTimezone} (original zone of this entry). ${
                editingTime
                  ? 'The correction is saved in this zone.'
                  : 'The original time and zone are preserved.'
              }`
            : deviceTimeZone
              ? `Time in ${deviceTimeZone} (this device).`
              : 'Reading this device’s time zone…'}
        </span>
      </div>

      {!scalar && 'arm' in form ? (
        <div className="field-row">
          <div className="field">
            <label htmlFor="arm">Arm (optional)</label>
            <select
              id="arm"
              className="select"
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
              className="select"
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
      ) : null}

      <div className="field">
        <label htmlFor="note">Note (optional)</label>
        <textarea
          id="note"
          name="note"
          className="input textarea"
          maxLength={4000}
          rows={3}
          value={form.note}
          disabled={formLocked}
          onChange={(event) => updateForm('note', event.target.value)}
        />
      </div>

      {error ? (
        <div className="callout callout-error" role="alert">
          <p className="callout-title">{error}</p>
          {isSessionExpiredMessage(error) ? (
            <a href="/login" target="_blank" rel="noreferrer">
              Open sign in in a new tab
            </a>
          ) : null}
          {conflictCurrent ? (
            <div className="callout-body">
              <p>
                Current saved value:{' '}
                <span className="numeric">
                  {conflictCurrent.data.kind === 'blood_pressure'
                    ? `${String(conflictCurrent.data.values.systolicMmhg)}/${String(conflictCurrent.data.values.diastolicMmhg)}`
                    : entrySummary(
                        conflictCurrent,
                        draftTracker ?? undefined,
                        settings?.weightUnit,
                      )}
                </span>{' '}
                {conflictCurrent.data.kind === 'blood_pressure' ? 'mmHg, ' : ', '}version{' '}
                {conflictCurrent.version}.
              </p>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => void loadCurrentVersion()}
              >
                Load saved version
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {operationId ? (
        <p className="field-hint">
          Inputs are locked so a retry uses the same identifier and unchanged values.
        </p>
      ) : null}
      {createConflict ? (
        <div className="callout">
          <p>
            Check the saved reading and compare it with your entered values before deciding whether
            they describe the same measurement.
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
            <div className="callout-body" aria-live="polite">
              {reconciliation.kind === 'saved' ? (
                <>
                  <p>
                    Saved reading:{' '}
                    {reconciliation.entry.data.kind === 'blood_pressure'
                      ? `${String(reconciliation.entry.data.values.systolicMmhg)}/${String(reconciliation.entry.data.values.diastolicMmhg)} mmHg`
                      : entrySummary(
                          reconciliation.entry,
                          draftTracker ?? undefined,
                          settings?.weightUnit,
                        )}
                    , version {reconciliation.entry.version}.
                  </p>
                  <p>
                    {t('entry.reconcile.recorded', {
                      hasZone: timeZone ? 'yes' : 'no',
                      time: timeZone ? entryDateTime(reconciliation.entry, timeZone, locale) : '',
                      zone: timeZone ?? '',
                      originalZone: reconciliation.entry.originalTimezone,
                      offset: fmt.count(reconciliation.entry.originalUtcOffsetMinutes),
                    })}
                    {reconciliation.entry.data.kind === 'blood_pressure' ? (
                      <>
                        {' '}
                        Pulse: {reconciliation.entry.data.values.pulseBpm ?? 'not recorded'}; arm:{' '}
                        {reconciliation.entry.data.values.arm ?? 'not recorded'}; posture:{' '}
                        {reconciliation.entry.data.values.posture ?? 'not recorded'}.
                      </>
                    ) : null}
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
                  No active saved reading is available for this identifier. It may have been deleted
                  or may not be accessible, so a previous save cannot be ruled out.
                </p>
              )}
              <p>
                Start a new reading only if these values describe a different measurement; otherwise
                you could create a duplicate.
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
        <p className="callout callout-success" role="status">
          {success}
        </p>
      ) : null}

      <div className="form-actions">
        <button className="button" type="submit" disabled={saving || reconciling || !entryZone}>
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
            disabled={formLocked}
            onClick={() => {
              void cancelEdit().then((left) => {
                if (left) {
                  closeSheet();
                }
              });
            }}
          >
            Cancel edit
          </button>
        ) : null}
      </div>
    </form>
  );
}
