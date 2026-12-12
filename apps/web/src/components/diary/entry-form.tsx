'use client';

import { formatLocalDateTime } from '@ownhealth/domain';
import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'use-intl';

import { entryDateTime, useDiary } from './diary-provider';
import { entrySummary } from './entry-summary';
import { useFormatters, useMessageText } from '../i18n/formatters';
import { useSettings } from '../settings/settings-provider';
import { useDisplay } from '../shell/display-provider';
import { checkCircle, warningCircle } from '@ownhealth/icons';
import { Icon } from '../ui/icon';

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
  const armLabel = (arm: string | null | undefined) =>
    arm === 'left'
      ? t('entry.form.armLeft')
      : arm === 'right'
        ? t('entry.form.armRight')
        : t('entry.form.notRecorded');
  const postureLabel = (posture: string | null | undefined) =>
    posture === 'sitting'
      ? t('entry.form.postureSitting')
      : posture === 'standing'
        ? t('entry.form.postureStanding')
        : posture === 'lying'
          ? t('entry.form.postureLying')
          : t('entry.form.notRecorded');
  const message = useMessageText();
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
            <legend className="visually-hidden">{t('entry.form.measurement')}</legend>
            <div className="field">
              <label htmlFor="systolic">{t('entry.form.systolic')}</label>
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
              <label htmlFor="diastolic">{t('entry.form.diastolic')}</label>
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
              <label htmlFor="pulse">{t('entry.form.pulse')}</label>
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
          <span>{t('entry.form.correctTime')}</span>
        </label>
      ) : null}
      <div className="field">
        <label htmlFor="measuredAtLocal">{t('entry.form.time')}</label>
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
            ? t('entry.form.zoneOriginal', {
                zone: editing.originalTimezone,
                editingTime: editingTime ? 'yes' : 'no',
              })
            : deviceTimeZone
              ? t('entry.form.zoneDevice', { zone: deviceTimeZone })
              : t('entry.form.zoneLoading')}
        </span>
      </div>

      {!scalar && 'arm' in form ? (
        <div className="field-row">
          <div className="field">
            <label htmlFor="arm">{t('entry.form.arm')}</label>
            <select
              id="arm"
              className="select"
              value={form.arm}
              disabled={formLocked}
              onChange={(event) => updateForm('arm', event.target.value)}
            >
              <option value="">{t('entry.form.notRecorded')}</option>
              <option value="left">{t('entry.form.armLeft')}</option>
              <option value="right">{t('entry.form.armRight')}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="posture">{t('entry.form.posture')}</label>
            <select
              id="posture"
              className="select"
              value={form.posture}
              disabled={formLocked}
              onChange={(event) => updateForm('posture', event.target.value)}
            >
              <option value="">{t('entry.form.notRecorded')}</option>
              <option value="sitting">{t('entry.form.postureSitting')}</option>
              <option value="standing">{t('entry.form.postureStanding')}</option>
              <option value="lying">{t('entry.form.postureLying')}</option>
            </select>
          </div>
        </div>
      ) : null}

      <div className="field">
        <label htmlFor="note">{t('entry.form.note')}</label>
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
          <p className="callout-title">
            <Icon icon={warningCircle} size="sm" />
            <span>{message(error)}</span>
          </p>
          {error.sessionExpired ? (
            <a href="/login" target="_blank" rel="noreferrer">
              {t('common.openSignIn')}
            </a>
          ) : null}
          {conflictCurrent ? (
            <div className="callout-body">
              <p>
                {t.rich('entry.form.currentValue', {
                  summary: entrySummary(
                    conflictCurrent,
                    t,
                    fmt,
                    draftTracker ?? undefined,
                    settings?.weightUnit,
                  ),
                  version: String(conflictCurrent.version),
                  value: (chunks) => <span className="numeric">{chunks}</span>,
                })}
              </p>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => void loadCurrentVersion()}
              >
                {t('notice.loadSaved')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {operationId ? <p className="field-hint">{t('entry.form.locked')}</p> : null}
      {createConflict ? (
        <div className="callout">
          <p>{t('entry.reconcile.compare')}</p>
          <button
            className="button button-secondary"
            type="button"
            disabled={saving || reconciling}
            onClick={() => void checkSavedReading()}
          >
            {reconciling ? t('entry.reconcile.checking') : t('entry.reconcile.check')}
          </button>
          {reconciliation ? (
            <div className="callout-body" aria-live="polite">
              {reconciliation.kind === 'saved' ? (
                <>
                  <p>
                    {t('entry.reconcile.saved', {
                      summary: entrySummary(
                        reconciliation.entry,
                        t,
                        fmt,
                        draftTracker ?? undefined,
                        settings?.weightUnit,
                      ),
                      version: String(reconciliation.entry.version),
                    })}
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
                        {t('entry.reconcile.arm', {
                          arm: armLabel(reconciliation.entry.data.values.arm),
                        })}{' '}
                        {t('entry.reconcile.posture', {
                          posture: postureLabel(reconciliation.entry.data.values.posture),
                        })}
                      </>
                    ) : null}
                  </p>
                  <p>
                    {t('entry.reconcile.note', {
                      hasNote: reconciliation.entry.note ? 'yes' : 'no',
                      note: reconciliation.entry.note ?? '',
                    })}
                  </p>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={saving || reconciling}
                    onClick={editReconciledReading}
                  >
                    {t('entry.reconcile.edit')}
                  </button>
                </>
              ) : (
                <p>{t('entry.reconcile.unavailable')}</p>
              )}
              <p>{t('entry.reconcile.startNewHint')}</p>
              <button
                className="button button-secondary"
                type="button"
                disabled={saving || reconciling}
                onClick={startNewReading}
              >
                {t('entry.reconcile.startNew')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {success ? (
        <p className="callout callout-success callout-title" role="status">
          <Icon icon={checkCircle} size="sm" />
          <span>{message(success)}</span>
        </p>
      ) : null}

      <div className="form-actions">
        <button className="button" type="submit" disabled={saving || reconciling || !entryZone}>
          {saving
            ? t('entry.form.saving')
            : operationId
              ? t('entry.form.retry')
              : editing
                ? t('entry.form.saveChanges')
                : t('entry.form.save')}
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
            {t('entry.form.cancelEdit')}
          </button>
        ) : null}
      </div>
    </form>
  );
}
