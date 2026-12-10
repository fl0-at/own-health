'use client';

import type { BloodPressureEntry, GenericEntry, GenericTracker } from '@ownhealth/contracts';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';

import { useFormatters, type Formatters, type Translator } from '../i18n/formatters';
import type { UiMessage } from '../i18n/ui-message';
import { unitLabel } from '../i18n/unit-label';
import { trackerDisplayName } from '../tracker-name';

import { useDisplay } from '../shell/display-provider';
import { useSettings } from '../settings/settings-provider';
import { useConfirm, type ConfirmOptions } from '../ui/confirm-dialog';
import {
  bloodPressureAdapter,
  bloodPressureEntry,
  genericBloodPressureEntry,
  type EntryFormValues,
} from './blood-pressure-adapter';
import {
  DiaryMachine,
  type DiaryConfirmRequest,
  type DiaryNotice,
  type DiaryOptions,
  type DiscardReason,
  type HistoryError,
  type KindAdapters,
} from './diary-machine';
import {
  countAdapter,
  durationAdapter,
  numericAdapter,
  type ScalarFormValues,
} from './scalar-adapter';
import { entrySummary } from './entry-summary';

/** Kinds with implemented forms; tracker creation remains API-only. */
export const KIND_ADAPTERS = {
  blood_pressure: bloodPressureAdapter,
  numeric: numericAdapter,
  count: countAdapter,
  duration: durationAdapter,
} as const satisfies KindAdapters;

const DIARY_OPTIONS: DiaryOptions = {
  adapters: KIND_ADAPTERS,
  defaultTracker: { kind: 'blood_pressure', builtinKey: 'blood_pressure' },
};

export type { DiaryNotice, HistoryError } from './diary-machine';

export type CreateReconciliation =
  { readonly kind: 'saved'; readonly entry: BloodPressureEntry } | { readonly kind: 'unavailable' };

export function entryDateTime(
  entry: { readonly occurredAt: string },
  timeZone: string,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(entry.occurredAt));
}

interface DiaryContextValue {
  readonly timeZone: string | null;
  readonly trackers: readonly GenericTracker[];
  readonly genericEntries: readonly GenericEntry[];
  readonly historyTrackerId: string | null;
  readonly filterHistory: (trackerId: string | null) => Promise<void>;
  readonly draftTracker: GenericTracker | null;
  readonly genericEditing: GenericEntry | null;
  readonly genericConflictCurrent: GenericEntry | null;
  readonly genericReconciliation: ReturnType<DiaryMachine['getSnapshot']>['reconciliation'];
  readonly trackerReady: boolean;
  readonly directoryReady: boolean;
  readonly initializing: boolean;
  readonly dashboardRefreshVersion: number;

  readonly form: EntryFormValues | ScalarFormValues;
  /** The language the draft's text is written in and parsed in. */
  readonly formLocale: string;
  readonly editing: BloodPressureEntry | null;
  readonly editingTime: boolean;
  readonly conflictCurrent: BloodPressureEntry | null;
  readonly operationId: string | null;
  readonly createConflict: boolean;
  readonly reconciliation: CreateReconciliation | null;
  readonly saving: boolean;
  readonly reconciling: boolean;
  readonly formLocked: boolean;
  readonly error: UiMessage | null;
  readonly success: UiMessage | null;

  readonly entries: readonly BloodPressureEntry[];
  readonly nextCursor: string | null;
  readonly loadingEntries: boolean;
  readonly historyError: HistoryError | null;

  readonly sheetOpen: boolean;
  readonly chooserOpen: boolean;
  readonly chooseTracker: (trackerId: string) => Promise<void>;
  readonly notice: DiaryNotice | null;

  readonly initializeTracker: () => Promise<void>;
  readonly loadEntries: (cursor?: string | null, replace?: boolean) => Promise<void>;
  /** Repeats the last reading-list request that failed (first page or "Load more"). */
  readonly retryHistory: () => Promise<void>;
  readonly updateForm: (
    field: keyof EntryFormValues | keyof ScalarFormValues,
    value: string,
  ) => void;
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
  readonly beginGenericEdit: (entry: GenericEntry) => Promise<void>;
  readonly deleteGenericEntry: (entry: GenericEntry) => Promise<boolean>;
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

const DISCARD_REASONS = {
  edit: 'edit',
  'cancel-edit': 'cancelEdit',
  'load-current': 'loadCurrent',
  'switch-tracker': 'switchTracker',
} as const satisfies Record<DiscardReason, string>;
function asBloodPressure(entry: GenericEntry | null): BloodPressureEntry | null {
  return entry?.data.kind === 'blood_pressure' ? bloodPressureEntry(entry) : null;
}

/** Renders the machine's confirmation requests with `ConfirmDialog`. */
function confirmOptions(
  request: DiaryConfirmRequest,
  timeZone: string | null,
  trackers: readonly GenericTracker[],
  t: Translator,
  fmt: Formatters,
): ConfirmOptions {
  switch (request.kind) {
    case 'storage-boundary': {
      const { tracker } = request;
      return {
        title: tracker ? t('confirm.boundary.titleTracker') : t('confirm.boundary.titleStorage'),
        body: (
          <>
            <p>
              {tracker
                ? t('confirm.boundary.tracker', {
                    tracker: trackerDisplayName(tracker, t),
                    min:
                      tracker.inputMin === null
                        ? t('confirm.boundary.noMinimum')
                        : fmt.decimal(tracker.inputMin),
                    max:
                      tracker.inputMax === null
                        ? t('confirm.boundary.noMaximum')
                        : fmt.decimal(tracker.inputMax),
                    unitKind:
                      tracker.kind === 'duration' ? 'seconds' : tracker.unit ? 'unit' : 'none',
                    unit: tracker.unit ? unitLabel(tracker.unit, tracker, t) : '',
                  })
                : t('confirm.boundary.storage')}
            </p>
            <p>{t('confirm.boundary.question')}</p>
          </>
        ),
        confirmLabel: t('confirm.boundary.confirm'),
        cancelLabel: t('confirm.boundary.cancel'),
      };
    }
    case 'discard': {
      const { editing } = request;
      return {
        title: editing ? t('confirm.discard.titleEdit') : t('confirm.discard.titleNew'),
        body: (
          <p>
            {t('confirm.discard.body', {
              subject: editing && timeZone ? 'edit' : 'new',
              when: editing && timeZone ? entryDateTime(editing, timeZone, fmt.locale) : '',
              reason: DISCARD_REASONS[request.reason],
            })}
          </p>
        ),
        confirmLabel: t('confirm.discard.confirm'),
        cancelLabel: t('confirm.discard.cancel'),
        destructive: true,
      };
    }
    case 'delete': {
      const summary = () => <ConfirmEntrySummary entry={request.entry} trackers={trackers} />;
      return {
        title: t('confirm.delete.title'),
        body: (
          <>
            <p>
              {timeZone
                ? t.rich('confirm.delete.summaryMeasured', {
                    summary,
                    when: entryDateTime(request.entry, timeZone, fmt.locale),
                  })
                : t.rich('confirm.delete.summary', { summary })}
            </p>
            <p>{t('confirm.delete.irreversible')}</p>
          </>
        ),
        confirmLabel: t('confirm.delete.confirm'),
        cancelLabel: t('confirm.delete.cancel'),
        destructive: true,
      };
    }
  }

  function ConfirmEntrySummary({
    entry,
    trackers,
  }: {
    readonly entry: GenericEntry;
    readonly trackers: readonly GenericTracker[];
  }) {
    const { settings } = useSettings();
    return entrySummary(
      entry,
      t,
      fmt,
      trackers.find((tracker) => tracker.id === entry.trackerId),
      settings?.weightUnit,
    );
  }
}

/** Confirmations are built when the machine asks, in the language shown at that moment. */
class ConfirmText {
  t: Translator;
  fmt: Formatters;

  constructor(t: Translator, fmt: Formatters) {
    this.t = t;
    this.fmt = fmt;
  }

  update(t: Translator, fmt: Formatters): void {
    this.t = t;
    this.fmt = fmt;
  }
}

/**
 * React binding of the diary machine, shared by the app shell, the entry
 * sheet, the dashboard and the history page. It lives in the authenticated
 * layout, so an unsaved draft or a pending (locked) save survives navigation
 * between pages and closing the sheet. The listed entries are those of the
 * active date range of `DisplayProvider`.
 */
export function DiaryProvider({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const { timeZone, deviceTimeZone, range } = useDisplay();
  const confirm = useConfirm();
  const t = useTranslations();
  const fmt = useFormatters();
  // `useConfirm()` is stable for the lifetime of `ConfirmProvider`.
  const [{ machine, text }] = useState(() => {
    const text = new ConfirmText(t, fmt);
    const created: DiaryMachine = new DiaryMachine(
      {
        fetch: (input, init) => fetch(input, init),
        confirm: (request) =>
          confirm(
            confirmOptions(
              request,
              created.getSnapshot().timeZone,
              created.getSnapshot().trackers,
              text.t,
              text.fmt,
            ),
          ),
        randomUUID: () => globalThis.crypto.randomUUID(),
        now: () => new Date().toISOString(),
        locale: () => text.fmt.locale,
      },
      DIARY_OPTIONS,
    );
    return { machine: created, text };
  });
  useEffect(() => {
    text.update(t, fmt);
  }, [text, t, fmt]);
  // Before paint, so a draft is never shown in one language and hinted in another.
  useLayoutEffect(() => {
    machine.relocalize(fmt.locale);
  }, [machine, fmt.locale]);
  const state = useSyncExternalStore(machine.subscribe, machine.getSnapshot, machine.getSnapshot);

  useEffect(() => {
    machine.setEnvironment(timeZone, deviceTimeZone, range);
  }, [machine, range, timeZone, deviceTimeZone]);

  // A new entry starts at "now" on this device once the device zone is known.
  useEffect(() => {
    if (!deviceTimeZone) {
      return;
    }
    const frame = window.requestAnimationFrame(() => machine.fillDefaultTime());
    return () => window.cancelAnimationFrame(frame);
  }, [machine, deviceTimeZone]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => void machine.initializeTracker());
    return () => window.cancelAnimationFrame(frame);
  }, [machine]);

  // A new range replaces the list: readings of the previous range never show under it.
  // History is still readable when every tracker is archived.
  const { directoryReady } = state;
  const bpId = state.trackers.find((tracker) => tracker.builtinKey === 'blood_pressure')?.id;
  const listVisible =
    pathname === '/history' ||
    (pathname === `/trackers/${bpId ?? ''}` && state.trackers.length === 1);
  const loadedRange = useRef<string | null>(null);
  useEffect(() => {
    if (!listVisible || !directoryReady || !range) {
      return;
    }
    const key = JSON.stringify({ range, timeZone });
    if (loadedRange.current === key) return;
    const frame = window.requestAnimationFrame(() => {
      loadedRange.current = key;
      machine.resetEntries();
      void machine.loadEntries();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [directoryReady, listVisible, machine, range, timeZone]);

  const entries = useMemo(
    () => state.entries.flatMap((entry) => asBloodPressure(entry) ?? []),
    [state.entries],
  );

  // BP list and dashboard rows do not carry the measurement-session link.
  function generic(entry: BloodPressureEntry): GenericEntry {
    return (
      machine.getSnapshot().entries.find((item) => item.id === entry.id) ??
      genericBloodPressureEntry(entry, machine.sessionIdFor(entry.id))
    );
  }

  const reconciled = state.reconciliation;
  const reconciledEntry = reconciled?.kind === 'saved' ? asBloodPressure(reconciled.entry) : null;

  const value: DiaryContextValue = {
    timeZone: state.timeZone,
    trackers: state.trackers,
    genericEntries: state.entries,
    historyTrackerId: state.historyTrackerId,
    filterHistory: (trackerId) => machine.filterHistory(trackerId),
    draftTracker: state.trackers.find((tracker) => tracker.id === state.draftTrackerId) ?? null,
    genericEditing: state.editing,
    genericConflictCurrent: state.conflictCurrent,
    genericReconciliation: state.reconciliation,
    trackerReady: state.trackerReady,
    directoryReady: state.directoryReady,
    initializing: state.initializing,
    dashboardRefreshVersion: state.dashboardRefreshVersion,
    // The kind-adapter seam owns the concrete form shape.
    form: state.form as EntryFormValues | ScalarFormValues,
    formLocale: state.formLocale,
    editing: asBloodPressure(state.editing),
    editingTime: state.editingTime,
    conflictCurrent: asBloodPressure(state.conflictCurrent),
    operationId: state.operationId,
    createConflict: state.createConflict,
    reconciliation:
      reconciled?.kind === 'saved'
        ? reconciledEntry && { kind: 'saved', entry: reconciledEntry }
        : reconciled,
    saving: state.saving,
    reconciling: state.reconciling,
    formLocked: state.formLocked,
    error: state.error,
    success: state.success,
    entries,
    nextCursor: state.nextCursor,
    loadingEntries: state.loadingEntries,
    historyError: state.historyError,
    sheetOpen: state.sheetOpen,
    chooserOpen: state.chooserOpen,
    chooseTracker: (trackerId) => machine.chooseTracker(trackerId),
    notice: state.notice,
    initializeTracker: () => machine.initializeTracker(),
    loadEntries: (cursor, replace) => machine.loadEntries(cursor, replace),
    retryHistory: () => machine.retryHistory(),
    updateForm: (field, fieldValue) => machine.updateForm(field, fieldValue),
    setEditingTime: (editingTime) => machine.setEditingTime(editingTime),
    submit: (event) => {
      event.preventDefault();
      return machine.submit();
    },
    checkSavedReading: () => machine.checkSavedReading(),
    editReconciledReading: () => machine.editReconciledReading(),
    startNewReading: () => machine.startNewReading(),
    beginEdit: (entry) => machine.beginEdit(generic(entry)),
    cancelEdit: () => machine.cancelEdit(),
    deleteEntry: (entry) => machine.deleteEntry(generic(entry)),
    beginGenericEdit: (entry) => machine.beginEdit(entry),
    deleteGenericEntry: (entry) => machine.deleteEntry(entry),
    loadCurrentVersion: () => machine.loadCurrentVersion(),
    openSheet: () => machine.openSheet(),
    closeSheet: () => machine.closeSheet(),
    dismissNotice: () => machine.dismissNotice(),
  };

  return <DiaryContext.Provider value={value}>{children}</DiaryContext.Provider>;
}
