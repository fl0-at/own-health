'use client';

import { useDiary } from './diary-provider';
import { EntryForm } from './entry-form';
import styles from './scalar-form.module.css';

function ScalarFields() {
  const { form, draftTracker: tracker, formLocked, updateForm } = useDiary();
  if (!tracker || !('value' in form))
    throw new Error('Scalar form requires a scalar tracker draft.');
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
      <legend className="visually-hidden">{tracker.name}</legend>
      {tracker.kind === 'duration' ? (
        <>
          {field('hours', 'Hours')}
          {field('minutes', 'Minutes (0–59)')}
          {form.seconds !== '0' ? field('seconds', 'Seconds (0–59)') : null}
          <p className={`field-hint ${styles.hint ?? ''}`}>
            Whole hours and minutes are stored as integer seconds. Existing leftover seconds are
            preserved.
          </p>
        </>
      ) : (
        field(
          'value',
          `${tracker.kind === 'count' ? 'Count' : tracker.name}${tracker.unit ? ` (${tracker.unit})` : ''}`,
          tracker.kind === 'numeric',
        )
      )}
      {tracker.kind === 'numeric' ? (
        <p className={`field-hint ${styles.hint ?? ''}`}>
          Values are saved exactly, without rounding. Configured display precision:{' '}
          {tracker.displayPrecision ?? 6}.
        </p>
      ) : null}
      {tracker.inputMin !== null || tracker.inputMax !== null ? (
        <p className={`field-hint ${styles.hint ?? ''}`}>
          Optional input bounds: {tracker.inputMin ?? 'no minimum'} to{' '}
          {tracker.inputMax ?? 'no maximum'}
          {tracker.kind === 'duration' ? ' seconds' : tracker.unit ? ` ${tracker.unit}` : ''}.
          Values outside these bounds need confirmation and are never changed.
        </p>
      ) : null}
    </fieldset>
  );
}

export function ScalarEntryForm() {
  return <EntryForm measurementFields={<ScalarFields />} scalar />;
}
