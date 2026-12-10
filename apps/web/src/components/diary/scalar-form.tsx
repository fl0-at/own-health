'use client';

import { useTranslations } from 'use-intl';
import { trackerDisplayName } from '../tracker-name';
import { unitLabel } from '../i18n/unit-label';
import { useFormatters } from '../i18n/formatters';
import { useDiary } from './diary-provider';
import { EntryForm } from './entry-form';
import styles from './scalar-form.module.css';
import { kilogramsToPounds, parseLocalizedDecimal } from '@ownhealth/domain';
import { useSettings } from '../settings/settings-provider';

function ScalarFields() {
  const t = useTranslations();
  const fmt = useFormatters();
  const { settings } = useSettings();
  const { form, formLocale, draftTracker: tracker, formLocked, updateForm } = useDiary();
  if (!tracker || !('value' in form))
    throw new Error('Scalar form requires a scalar tracker draft.');
  const weight = tracker.builtinKey === 'weight';
  const name = trackerDisplayName(tracker, t);
  const unit = tracker.unit ? unitLabel(tracker.unit, tracker, t) : null;
  const parsed = parseLocalizedDecimal(form.value, formLocale);
  const field = (
    name: 'value' | 'hours' | 'minutes' | 'seconds',
    label: string,
    decimal = false,
  ) => (
    <div className="field" key={name}>
      <label htmlFor={`scalar-${name}`}>{label}</label>
      <input
        id={`scalar-${name}`}
        name={name}
        data-autofocus={name === 'value' || name === 'hours' ? true : undefined}
        className="input input-measurement"
        type="text"
        inputMode={decimal ? 'decimal' : 'numeric'}
        required
        value={form[name]}
        disabled={formLocked}
        onChange={(event) => updateForm(name, event.target.value)}
      />
    </div>
  );
  return (
    <fieldset className={styles.fields}>
      <legend className="visually-hidden">{name}</legend>
      {tracker.kind === 'duration' ? (
        <>
          {field('hours', t('entry.scalar.hours'))}
          {field('minutes', t('entry.scalar.minutes'))}
          {form.seconds !== '0' ? field('seconds', t('entry.scalar.seconds')) : null}
          <p className={`field-hint ${styles.hint ?? ''}`}>{t('entry.scalar.durationHint')}</p>
        </>
      ) : (
        field(
          'value',
          t('entry.scalar.value', {
            kind: tracker.kind,
            tracker: name,
            hasUnit: unit ? 'yes' : 'no',
            unit: unit ?? '',
          }),
          tracker.kind === 'numeric',
        )
      )}
      {tracker.kind === 'numeric' ? (
        <p className={`field-hint ${styles.hint ?? ''}`}>
          {t('entry.scalar.precision', { precision: fmt.count(tracker.displayPrecision ?? 6) })}
        </p>
      ) : null}
      {weight && settings?.weightUnit === 'lb' ? (
        <p role="status" className={`field-hint ${styles.hint ?? ''}`}>
          {parsed.ok
            ? t('entry.scalar.poundsEquivalent', {
                pounds: fmt.decimal(kilogramsToPounds(parsed.value)),
              })
            : t('entry.scalar.poundsInvalid')}
        </p>
      ) : null}
      {tracker.inputMin !== null || tracker.inputMax !== null ? (
        <p className={`field-hint ${styles.hint ?? ''}`}>
          {t('entry.scalar.bounds', {
            min:
              tracker.inputMin === null
                ? t('entry.scalar.noMinimum')
                : fmt.decimal(tracker.inputMin),
            max:
              tracker.inputMax === null
                ? t('entry.scalar.noMaximum')
                : fmt.decimal(tracker.inputMax),
            unitKind: tracker.kind === 'duration' ? 'seconds' : unit ? 'unit' : 'other',
            unit: unit ?? '',
          })}
        </p>
      ) : null}
    </fieldset>
  );
}

export function ScalarEntryForm() {
  return <EntryForm measurementFields={<ScalarFields />} scalar />;
}
