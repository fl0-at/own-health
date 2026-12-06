'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { formatLocalDateSpan } from '../format';
import { CalendarIcon, ChevronDownIcon } from '../ui/icons';
import { RANGE_PRESET_DAYS, useDisplay } from './display-provider';
import styles from './date-range-selector.module.css';

/**
 * Top-bar control for the active date range (see `DisplayProvider`). A
 * disclosure button opens a non-modal panel with presets and a custom range;
 * Escape, a choice or a click outside closes it.
 */
export function DateRangeSelector() {
  const { timeZone, range, choosePreset, applyCustomRange } = useDisplay();
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [throughDate, setThroughDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    function closeOnOutsidePointer(event: PointerEvent): void {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  function openPanel(): void {
    if (!range) {
      return;
    }
    setFromDate(range.fromDate);
    setThroughDate(range.throughDate);
    setError(null);
    setOpen(true);
  }

  function close(): void {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close();
    }
  }

  function onPreset(days: number): void {
    choosePreset(days);
    close();
  }

  function onApply(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const problem = applyCustomRange(fromDate, throughDate);
    if (problem) {
      setError(problem);
      return;
    }
    close();
  }

  return (
    <div className={styles.root} ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        className={styles.trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={!range}
        onClick={() => (open ? close() : openPanel())}
      >
        <CalendarIcon className={styles.icon} />
        <span className="visually-hidden">Date range: </span>
        <span className={styles.label}>
          {range ? formatLocalDateSpan(range.fromDate, range.throughDate) : 'Unavailable'}
        </span>
        <ChevronDownIcon className={styles.chevron} />
      </button>

      <div id={panelId} className={styles.panel} hidden={!open}>
        <p className={styles.title}>Date range</p>
        <p className={styles.hint}>
          Calendar days in {timeZone ?? 'the settings time zone'} (from Settings), inclusive. The
          dashboard and history use the same range.
        </p>
        <div className={styles.presets} role="group" aria-label="Quick date ranges">
          {RANGE_PRESET_DAYS.map((days) => (
            <button
              className="button button-secondary button-small"
              type="button"
              key={days}
              aria-pressed={range?.presetDays === days}
              onClick={() => onPreset(days)}
            >
              Last {days} days
            </button>
          ))}
        </div>
        <form className={styles.custom} onSubmit={onApply} noValidate>
          <div className={styles.dates}>
            <div className="field">
              <label htmlFor="range-from-date">From</label>
              <input
                id="range-from-date"
                type="date"
                required
                value={fromDate}
                aria-invalid={error ? true : undefined}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  setError(null);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="range-through-date">Through</label>
              <input
                id="range-through-date"
                type="date"
                required
                value={throughDate}
                aria-invalid={error ? true : undefined}
                onChange={(event) => {
                  setThroughDate(event.target.value);
                  setError(null);
                }}
              />
            </div>
          </div>
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="button" type="submit">
            Apply range
          </button>
        </form>
      </div>
    </div>
  );
}
