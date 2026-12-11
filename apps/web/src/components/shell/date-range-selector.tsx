'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';

import { useTranslations } from 'use-intl';

import { useFormatters } from '../i18n/formatters';
import { calendarBlank, caretDown, warningCircle } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import { RANGE_PRESET_DAYS, useDisplay, type RangeProblem } from './display-provider';
import styles from './date-range-selector.module.css';

/**
 * Top-bar control for the active date range (see `DisplayProvider`). A
 * disclosure button opens a non-modal panel with presets and a custom range;
 * Escape, a choice or a click outside closes it.
 */
export function DateRangeSelector() {
  const t = useTranslations();
  const fmt = useFormatters();
  const { timeZone, range, choosePreset, applyCustomRange } = useDisplay();
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [throughDate, setThroughDate] = useState('');
  const [error, setError] = useState<RangeProblem | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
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

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!open || !panel || !trigger) {
      return;
    }
    // The global bottom navigation (shell.css); hidden (zero height) on wider screens.
    const nav = document.querySelector('.bottom-nav');
    function fit(): void {
      if (!panel) {
        return;
      }
      const viewportBottom = document.documentElement.clientHeight;
      const navBox = nav?.getBoundingClientRect();
      const limit =
        navBox && navBox.height > 0 ? Math.min(navBox.top, viewportBottom) : viewportBottom;
      const space = Math.max(0, Math.floor(limit - panel.getBoundingClientRect().top));
      panel.style.setProperty('--range-panel-space', `${space}px`);
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(trigger);
    if (nav) observer.observe(nav);
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', fit);
    };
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
        <Icon className={styles.icon} icon={calendarBlank} />
        {t.rich('range.trigger', {
          span: range
            ? fmt.localDateSpan(range.fromDate, range.throughDate)
            : t('common.unavailable'),
          hidden: (chunks) => <span className="visually-hidden">{chunks}</span>,
          label: (chunks) => <span className={styles.label}>{chunks}</span>,
        })}
        <Icon className={styles.chevron} icon={caretDown} />
      </button>

      <div id={panelId} ref={panelRef} className={styles.panel} hidden={!open}>
        <p className={styles.title}>{t('range.title')}</p>
        <p className={styles.hint}>
          {t('range.hint', { hasZone: timeZone ? 'yes' : 'no', zone: timeZone ?? '' })}
        </p>
        <div className={styles.presets} role="group" aria-label={t('range.presets')}>
          {RANGE_PRESET_DAYS.map((days) => (
            <button
              className="button button-secondary button-small"
              type="button"
              key={days}
              aria-pressed={range?.presetDays === days}
              onClick={() => onPreset(days)}
            >
              {t('range.preset', { days })}
            </button>
          ))}
        </div>
        <form className={styles.custom} onSubmit={onApply} noValidate>
          <div className={styles.dates}>
            <div className="field">
              <label htmlFor="range-from-date">{t('range.from')}</label>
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
              <label htmlFor="range-through-date">{t('range.through')}</label>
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
              <Icon icon={warningCircle} size="sm" />
              <span>{t(error)}</span>
            </p>
          ) : null}
          <button className="button" type="submit">
            {t('range.apply')}
          </button>
        </form>
      </div>
    </div>
  );
}
