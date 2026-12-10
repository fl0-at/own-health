import {
  API_V1_PATHS,
  EntryMutationSchema,
  GenericEntrySchema,
  GenericVersionConflictSchema,
  MutationResultSchema,
  TrackerListResponseSchema,
  type EntryMutation,
  type GenericEntry,
  type GenericTracker,
} from '@ownhealth/contracts';
import { formatLocalDateTime, type TrackerKind } from '@ownhealth/domain';

import { problemKey, uiMessage, type MessageKey, type UiMessage } from '../i18n/ui-message';
import { MutationLockedError, PendingMutations } from './pending-mutations';
import type { DraftForm, KindAdapter, KindAdapters, KindMessages } from './kind-adapter';
import { HistoryLoadError, readEntryPage } from './read-entry-page';

export type { DraftForm, KindAdapter, KindAdapters, KindMessages } from './kind-adapter';

type KindUiMessages = { readonly [K in keyof KindMessages]: UiMessage };

const SESSION_EXPIRED_MESSAGES: ReadonlySet<string> = new Set([
  'createSessionExpired',
  'updateSessionExpired',
]);

function uiMessages(messages: KindMessages): KindUiMessages {
  return Object.fromEntries(
    (Object.entries(messages) as [string, MessageKey][]).map(([name, key]) => [
      name,
      uiMessage(key, undefined, SESSION_EXPIRED_MESSAGES.has(name)),
    ]),
  ) as unknown as KindUiMessages;
}

export type Reconciliation =
  { readonly kind: 'saved'; readonly entry: GenericEntry } | { readonly kind: 'unavailable' };

/**
 * Page-level feedback for outcomes that happen while the entry sheet is
 * closed (a completed save, a deletion). Errors inside the sheet stay there.
 */
export interface DiaryNotice {
  readonly tone: 'success' | 'error';
  readonly message: UiMessage;
  /** Offer to load the current version after a delete version conflict. */
  readonly offerCurrentVersion?: boolean;
}

/** Why the entry list could not be loaded. Never shown as an empty list. */
export interface HistoryError {
  readonly message: UiMessage;
  readonly sessionExpired: boolean;
}

export interface DisplayRange {
  readonly fromDate: string;
  readonly throughDate: string;
}

export type DiscardReason = 'edit' | 'cancel-edit' | 'load-current' | 'switch-tracker';

/** Confirmations as data; the React layer renders them with `ConfirmDialog`. */
export type DiaryConfirmRequest =
  | { readonly kind: 'storage-boundary'; readonly tracker?: GenericTracker }
  | {
      readonly kind: 'discard';
      readonly reason: DiscardReason;
      readonly editing: GenericEntry | null;
    }
  | { readonly kind: 'delete'; readonly entry: GenericEntry };

export interface DiaryPorts {
  fetch(input: string, init?: RequestInit): Promise<Response>;
  confirm(request: DiaryConfirmRequest): Promise<boolean>;
  randomUUID(): string;
  /** The current instant as an ISO string. */
  now(): string;
  /** The UI language: decimals are typed and prefilled in its format. */
  locale(): string;
}

export interface DiaryOptions {
  /** Kinds that can be recorded; trackers of other kinds cannot be selected. */
  readonly adapters: KindAdapters;
  /** The active built-in tracker selected once the directory has loaded. */
  readonly defaultTracker: {
    readonly kind: TrackerKind;
    readonly builtinKey: NonNullable<GenericTracker['builtinKey']>;
  };
}

export interface DiaryState {
  /** The settings zone: day boundaries and display of listed entries. */
  readonly timeZone: string | null;
  /** This device's zone: "now" and the recorded zone of new entries. */
  readonly deviceTimeZone: string | null;
  readonly trackers: readonly GenericTracker[];
  /** The tracker whose entries are listed. */
  readonly selectedTrackerId: string | null;
  readonly historyTrackerId: string | null;
  /** The tracker of the single draft; differs from the listed one while editing elsewhere. */
  readonly draftTrackerId: string | null;
  readonly trackerReady: boolean;
  readonly directoryReady: boolean;
  readonly initializing: boolean;
  readonly dashboardRefreshVersion: number;

  readonly form: DraftForm;
  /**
   * The language the draft's text is written in. Every parse and prefill of the draft
   * uses it; `relocalize` rewrites the text and moves it to a new UI language.
   */
  readonly formLocale: string;
  readonly editing: GenericEntry | null;
  readonly editingTime: boolean;
  readonly conflictCurrent: GenericEntry | null;
  readonly operationId: string | null;
  readonly createConflict: boolean;
  readonly reconciliation: Reconciliation | null;
  readonly updatePending: boolean;
  readonly confirmedBoundary: string | null;
  readonly draftSaving: boolean;
  readonly deletesInFlight: number;
  readonly reconciling: boolean;
  /** Derived: a draft save or any delete is running. */
  readonly saving: boolean;
  /** Derived: the single draft cannot be edited or replaced. */
  readonly formLocked: boolean;
  readonly error: UiMessage | null;
  readonly success: UiMessage | null;

  readonly entries: readonly GenericEntry[];
  readonly nextCursor: string | null;
  readonly loadingEntries: boolean;
  readonly historyError: HistoryError | null;

  readonly sheetOpen: boolean;
  readonly chooserOpen: boolean;
  readonly notice: DiaryNotice | null;
}

function withDerived(state: DiaryState): DiaryState {
  const saving = state.draftSaving || state.deletesInFlight > 0;
  return {
    ...state,
    saving,
    formLocked: saving || state.reconciling || state.operationId !== null || state.updatePending,
  };
}

/** Outcome of a draft-free create; `uncertain` retains the envelope for an identical retry. */
export interface DirectResult {
  readonly outcome: 'created' | 'uncertain' | 'rejected' | 'invalid' | 'locked' | 'unavailable';
  readonly entityId: string | null;
  readonly message: UiMessage | null;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/**
 * Framework-independent client state of the diary: the tracker directory, the
 * single entry draft, the listed entries and every mutation flow (create,
 * update, delete, uncertain-save reconciliation and version conflicts).
 * Mutation envelopes are retained and locked per tracker and entry.
 */
export class DiaryMachine {
  private state: DiaryState;
  private readonly listeners = new Set<() => void>();
  private readonly pending = new PendingMutations();
  private readonly sessionIds = new Map<string, string | null>();
  private readonly defaultAdapter: KindAdapter;
  private entriesRequest = 0;
  private lastEntriesRequest: { cursor: string | null; replace: boolean } = {
    cursor: null,
    replace: true,
  };
  private range: DisplayRange | null = null;

  constructor(
    private readonly ports: DiaryPorts,
    private readonly options: DiaryOptions,
  ) {
    const defaultAdapter = options.adapters[options.defaultTracker.kind];
    if (!defaultAdapter) {
      throw new Error('The default tracker kind needs an adapter.');
    }
    this.defaultAdapter = defaultAdapter;
    this.state = withDerived({
      timeZone: null,
      deviceTimeZone: null,
      trackers: [],
      selectedTrackerId: null,
      historyTrackerId: null,
      draftTrackerId: null,
      trackerReady: false,
      directoryReady: false,
      initializing: true,
      dashboardRefreshVersion: 0,
      form: defaultAdapter.emptyForm(),
      formLocale: ports.locale(),
      editing: null,
      editingTime: false,
      conflictCurrent: null,
      operationId: null,
      createConflict: false,
      reconciliation: null,
      updatePending: false,
      confirmedBoundary: null,
      draftSaving: false,
      deletesInFlight: 0,
      reconciling: false,
      saving: false,
      formLocked: false,
      error: null,
      success: null,
      entries: [],
      nextCursor: null,
      loadingEntries: false,
      historyError: null,
      sheetOpen: false,
      chooserOpen: false,
      notice: null,
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): DiaryState => this.state;

  private set(patch: Partial<DiaryState>): void {
    this.state = withDerived({ ...this.state, ...patch });
    for (const listener of this.listeners) listener();
  }

  private adapterFor(trackerId: string | null): KindAdapter | null {
    const tracker = this.state.trackers.find((item) => item.id === trackerId);
    return tracker ? (this.options.adapters[tracker.kind] ?? null) : null;
  }

  /** The adapter of the draft's tracker; the default kind until the directory loads. */
  private get adapter(): KindAdapter {
    return this.adapterFor(this.state.draftTrackerId) ?? this.defaultAdapter;
  }

  /** The draft holds a running or uncertain envelope and must not change tracker. */
  private get draftHeld(): boolean {
    const { operationId, updatePending, draftSaving, reconciling } = this.state;
    return operationId !== null || updatePending || draftSaving || reconciling;
  }

  /** The adapter that will own the draft for this entry, or null if it cannot. */
  private draftAdapterFor(entry: GenericEntry): KindAdapter | null {
    if (entry.trackerId === this.state.draftTrackerId) return this.adapter;
    return this.draftHeld ? null : this.adapterFor(entry.trackerId);
  }

  /** Moving the draft to another tracker drops the previous kind's boundary confirmation. */
  private draftTrackerPatch(trackerId: string): Partial<DiaryState> {
    return trackerId === this.state.draftTrackerId
      ? {}
      : { draftTrackerId: trackerId, confirmedBoundary: null };
  }

  private get messages(): KindUiMessages {
    return uiMessages(this.adapter.messages);
  }

  /** The UI language now; only drafts created outside the single draft use it directly. */
  private get uiLocale(): string {
    return this.ports.locale();
  }

  /** The language of the single draft's text. */
  private get locale(): string {
    return this.state.formLocale;
  }

  private invalidValues(adapter: KindAdapter, form: DraftForm, locale = this.locale): UiMessage {
    return uiMessage(adapter.invalidValues?.(form, locale) ?? adapter.messages.invalidValues);
  }

  /** "Now" on this device's clock, empty until the device zone is known. */
  private nowLocal(): string {
    const { deviceTimeZone } = this.state;
    return deviceTimeZone ? formatLocalDateTime(this.ports.now(), deviceTimeZone) : '';
  }

  private freshForm(): DraftForm {
    return { ...this.adapter.emptyForm(), measuredAtLocal: this.nowLocal() };
  }

  private send(path: string, init: RequestInit = {}): Promise<Response> {
    return this.ports.fetch(path, { ...init, credentials: 'same-origin', cache: 'no-store' });
  }

  /** Diary wording for a problem body; other codes use their `errors.*` message. */
  private problemMessage(value: unknown, messages = this.messages): UiMessage | null {
    const key = problemKey(value);
    switch (key) {
      case null:
        return null;
      case 'errors.ambiguous_local_time':
        return uiMessage('diary.time.ambiguous');
      case 'errors.nonexistent_local_time':
        return uiMessage('diary.time.nonexistent');
      case 'errors.invalid_time_zone':
        return uiMessage('diary.time.invalidZone');
      case 'errors.tracker_not_initialized':
        return messages.trackerNotInitialized;
      case 'errors.unauthenticated':
        return uiMessage('diary.sessionExpired', undefined, true);
      case 'errors.version_conflict':
        return messages.versionConflictProblem;
      case 'errors.entry_id_conflict':
        return messages.needsReview;
      case 'errors.date_range_too_large':
        return uiMessage('diary.dateRangeTooLarge');
      default:
        return uiMessage(key);
    }
  }

  /** Measurement-session links of known entries; BP list rows do not carry them. */
  sessionIdFor(entryId: string): string | null {
    return this.sessionIds.get(entryId) ?? null;
  }

  setEnvironment(
    timeZone: string | null,
    deviceTimeZone: string | null,
    range: DisplayRange | null,
  ): void {
    this.range = range;
    if (timeZone !== this.state.timeZone || deviceTimeZone !== this.state.deviceTimeZone) {
      this.set({ timeZone, deviceTimeZone });
    }
  }

  /** A new draft starts at "now" once the device time zone is known. */
  fillDefaultTime(): void {
    const { form, editing } = this.state;
    if (!editing && !form.measuredAtLocal) {
      const measuredAtLocal = this.nowLocal();
      if (measuredAtLocal) this.set({ form: { ...form, measuredAtLocal } });
    }
  }

  async initializeTracker(): Promise<void> {
    this.set({ initializing: true, error: null });
    try {
      const response = await this.send(API_V1_PATHS.trackers);
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        this.set({ error: this.problemMessage(body) ?? this.messages.setupFailed });
        return;
      }
      const result = TrackerListResponseSchema.safeParse(await response.json());
      if (!result.success) {
        this.set({ error: this.messages.setupFailed });
        return;
      }
      this.set({ trackers: result.data.trackers, directoryReady: true });
      const { kind, builtinKey } = this.options.defaultTracker;
      const tracker =
        result.data.trackers.find(
          (item) =>
            item.kind === kind && item.builtinKey === builtinKey && item.archivedAt === null,
        ) ??
        result.data.trackers.find(
          (item) => item.archivedAt === null && this.options.adapters[item.kind],
        );
      if (!tracker) {
        this.set({ error: this.messages.setupFailed });
        return;
      }
      const adapter = this.options.adapters[tracker.kind];
      if (!adapter) {
        this.set({ error: this.messages.setupFailed });
        return;
      }
      this.set({
        selectedTrackerId: tracker.id,
        draftTrackerId: tracker.id,
        trackerReady: true,
        ...(tracker.kind !== this.defaultAdapter.kind ? { form: adapter.emptyForm() } : {}),
      });
      this.fillDefaultTime();
    } catch {
      this.set({ error: this.messages.setupUnreachable });
    } finally {
      this.set({ initializing: false });
    }
  }

  /** A new range or tracker replaces the list: rows of the previous one never show under it. */
  resetEntries(): void {
    this.set({ entries: [], nextCursor: null });
  }

  retryHistory(): Promise<void> {
    return this.loadEntries(this.lastEntriesRequest.cursor, this.lastEntriesRequest.replace);
  }

  async loadEntries(cursor: string | null = null, replace = true): Promise<void> {
    const { timeZone, directoryReady, historyTrackerId } = this.state;
    const range = this.range;
    if (!timeZone || !range || !directoryReady) {
      return;
    }
    // Only the newest request may change the list (the range can change mid-flight).
    const request = ++this.entriesRequest;
    const isCurrent = () => request === this.entriesRequest;
    this.lastEntriesRequest = { cursor, replace };
    this.set({ loadingEntries: true, historyError: null });
    // A failed first page must not leave rows of a previous range on screen; a failed
    // "Load more" keeps the pages that did load.
    const failHistory = (failure: HistoryError) => {
      this.set(
        replace
          ? { historyError: failure, entries: [], nextCursor: null }
          : { historyError: failure },
      );
    };
    const query = new URLSearchParams({
      timeZone,
      fromDate: range.fromDate,
      throughDate: range.throughDate,
      limit: '20',
    });
    if (historyTrackerId) query.set('trackerId', historyTrackerId);
    if (cursor) {
      query.set('cursor', cursor);
    }
    try {
      const response = await this.send(`${API_V1_PATHS.entries}?${query.toString()}`);
      if (!isCurrent()) {
        return;
      }
      const result = await readEntryPage(response);
      if (!isCurrent()) {
        return;
      }
      for (const entry of result.entries) {
        this.sessionIds.set(entry.id, entry.measurementSessionId);
      }
      this.set({
        entries: replace ? result.entries : [...this.state.entries, ...result.entries],
        nextCursor: result.nextCursor,
      });
    } catch (error) {
      if (isCurrent()) {
        failHistory({
          message:
            error instanceof HistoryLoadError
              ? error.uiMessage
              : uiMessage('diary.history.unreachable'),
          sessionExpired: error instanceof HistoryLoadError && error.sessionExpired,
        });
      }
    } finally {
      if (isCurrent()) {
        this.set({ loadingEntries: false });
      }
    }
  }

  updateForm(field: string, value: string): void {
    this.set({
      form: { ...this.state.form, [field]: value },
      error: null,
      success: null,
      ...(this.adapter.resetsBoundaryConfirmation(field) ? { confirmedBoundary: null } : {}),
    });
  }

  /**
   * Moves the draft to a new UI language: typed decimals are rewritten to its format
   * with the same digits, so the text shown, the format hints and what is parsed agree.
   * A retained envelope is unaffected; it is never rebuilt from the draft.
   */
  relocalize(locale: string): void {
    const { form, formLocale } = this.state;
    if (locale === formLocale) return;
    this.set({
      form: this.adapter.relocalizeForm?.(form, formLocale, locale) ?? form,
      formLocale: locale,
    });
  }

  setEditingTime(value: boolean): void {
    this.set({ editingTime: value });
  }

  openSheet(): void {
    const active = this.state.trackers.filter(
      (tracker) => tracker.archivedAt === null && this.options.adapters[tracker.kind],
    );
    this.set({
      notice: null,
      chooserOpen: active.length > 1 && !this.draftHeld,
      sheetOpen: active.length <= 1 || this.draftHeld,
    });
  }

  closeSheet(): void {
    this.set({ sheetOpen: false, chooserOpen: false });
  }

  async chooseTracker(trackerId: string): Promise<void> {
    if (await this.selectTracker(trackerId)) {
      this.set({ chooserOpen: false, sheetOpen: true });
    }
  }

  dismissNotice(): void {
    this.set({ notice: null });
  }

  // A completed save closes the sheet; its confirmation moves to the page.
  private completeSave(message: UiMessage): void {
    this.set({ success: null, sheetOpen: false, notice: { tone: 'success', message } });
  }

  private refreshDashboard(): void {
    this.set({ dashboardRefreshVersion: this.state.dashboardRefreshVersion + 1 });
  }

  private rememberSession(entry: GenericEntry): void {
    this.sessionIds.set(entry.id, entry.measurementSessionId);
  }

  async submit(): Promise<void> {
    this.set({ error: null, success: null });
    const {
      trackerReady,
      deviceTimeZone,
      editing: editingAtStart,
      draftTrackerId: trackerId,
    } = this.state;
    // Corrections use the entry's own zone; only new entries need the device zone.
    if (!trackerReady || !trackerId || (!editingAtStart && !deviceTimeZone)) {
      this.set({ error: this.messages.notReady });
      return;
    }

    // A retained envelope is resent unchanged: the draft is not parsed again, so neither a
    // language change nor an edit to a locked form can alter what is retried.
    const retained = editingAtStart
      ? this.pending.get(trackerId, editingAtStart.id, 'update')
      : this.state.operationId
        ? this.pending.get(trackerId, this.state.operationId, 'create')
        : undefined;
    if (retained) {
      if (editingAtStart) {
        await this.submitUpdate(trackerId, editingAtStart, retained);
      } else if (deviceTimeZone) {
        await this.submitCreate(trackerId, deviceTimeZone, retained);
      }
      return;
    }

    const tracker = this.state.trackers.find((item) => item.id === trackerId);
    const boundarySignature = this.adapter.boundarySignature(this.state.form, this.locale, tracker);
    if (boundarySignature !== null && this.state.confirmedBoundary !== boundarySignature) {
      if (
        !(await this.ports.confirm({
          kind: 'storage-boundary',
          ...(tracker && tracker.kind !== 'blood_pressure' ? { tracker } : {}),
        }))
      ) {
        return;
      }
      this.set({ confirmedBoundary: boundarySignature });
    }

    const { editing } = this.state;
    if (editing) {
      await this.submitUpdate(trackerId, editing);
    } else if (deviceTimeZone) {
      await this.submitCreate(trackerId, deviceTimeZone);
    } else {
      this.set({ error: this.messages.notReady });
    }
  }

  private acquire(trackerId: string, mutation: EntryMutation): (() => void) | null {
    try {
      return this.pending.acquire(trackerId, mutation);
    } catch (lockError) {
      if (!(lockError instanceof MutationLockedError)) throw lockError;
      return null;
    }
  }

  private confirmedMutation(mutation: EntryMutation): EntryMutation {
    if (mutation.operation === 'delete') return mutation;
    return EntryMutationSchema.parse({
      ...mutation,
      payload: { ...mutation.payload, confirmUnusualValue: this.state.confirmedBoundary !== null },
    });
  }

  private async submitUpdate(
    trackerId: string,
    editing: GenericEntry,
    retained = this.pending.get(trackerId, editing.id, 'update'),
  ): Promise<void> {
    let mutation = retained;
    if (!mutation) {
      const proposed = this.adapter.updateMutation(
        this.state.form,
        editing,
        this.state.editingTime,
        editing.originalTimezone,
        this.sessionIds.get(editing.id) ?? editing.measurementSessionId,
        this.ports.randomUUID(),
        this.locale,
      );
      if (!proposed) {
        this.set({ error: this.invalidValues(this.adapter, this.state.form) });
        return;
      }
      mutation = this.confirmedMutation(proposed);
    }
    this.set({ draftSaving: true });
    const release = this.acquire(trackerId, mutation);
    if (!release) {
      this.set({ draftSaving: false, error: this.messages.locked });
      return;
    }
    const uncertain = (error: UiMessage) => {
      this.pending.remember(trackerId, mutation);
      this.set({ updatePending: true, error });
    };
    try {
      const response = await this.send(`/api/v1/trackers/${trackerId}/entries/${editing.id}`, {
        method: 'PUT',
        headers: JSON_HEADERS,
        body: JSON.stringify(mutation),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 409) {
        const conflict = GenericVersionConflictSchema.safeParse(body);
        if (conflict.success && conflict.data.current) {
          this.rememberSession(conflict.data.current);
          this.set({ conflictCurrent: conflict.data.current });
        }
        this.pending.forget(trackerId, editing.id, 'update');
        this.set({ error: this.messages.updateConflict, updatePending: false });
        return;
      }
      if (!response.ok) {
        const error =
          this.problemMessage(body) ??
          (response.status === 401
            ? this.messages.updateSessionExpired
            : this.messages.updateFailed);
        if (response.status >= 500) {
          uncertain(error);
        } else {
          this.set({ error });
        }
        return;
      }
      const updated = MutationResultSchema.safeParse(body);
      if (
        !updated.success ||
        updated.data.entryId !== editing.id ||
        updated.data.outcome !== 'updated'
      ) {
        uncertain(this.messages.updateUnverified);
        return;
      }
      this.pending.forget(trackerId, editing.id, 'update');
      this.set({ updatePending: false });
      this.completeSave(this.messages.updated);
      this.refreshDashboard();
      this.set({
        editing: null,
        editingTime: false,
        conflictCurrent: null,
        confirmedBoundary: null,
        form: this.freshForm(),
      });
      await this.loadEntries();
    } catch {
      uncertain(this.messages.updateUncertain);
    } finally {
      release();
      this.set({ draftSaving: false });
    }
  }

  private async submitCreate(
    trackerId: string,
    timeZone: string,
    retained?: EntryMutation,
  ): Promise<void> {
    const { operationId } = this.state;
    const id = operationId ?? this.ports.randomUUID();
    let mutation = retained ?? this.pending.get(trackerId, id, 'create');
    if (!mutation) {
      const proposed = this.adapter.createMutation(
        this.state.form,
        id,
        this.ports.randomUUID(),
        timeZone,
        this.locale,
      );
      if (!proposed) {
        this.set({ error: this.invalidValues(this.adapter, this.state.form) });
        return;
      }
      mutation = this.confirmedMutation(proposed);
    }
    this.set({ draftSaving: true });
    const release = this.acquire(trackerId, mutation);
    if (!release) {
      this.set({ draftSaving: false, error: this.messages.locked });
      return;
    }
    const retain = (patch: Partial<DiaryState>) => {
      this.pending.remember(trackerId, mutation);
      this.set({ operationId: id, ...patch });
    };
    try {
      const response = await this.send(`/api/v1/trackers/${trackerId}/entries`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify(mutation),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const idConflict = problemKey(body) === 'errors.entry_id_conflict';
        if (operationId !== null || response.status >= 500 || idConflict) {
          retain({});
        } else {
          this.pending.forget(trackerId, id, 'create');
          this.set({ operationId: null });
        }
        if (idConflict) {
          this.set({ createConflict: true, reconciliation: null });
        }
        this.set({
          error:
            this.problemMessage(body) ??
            (response.status === 401
              ? this.messages.createSessionExpired
              : this.messages.createFailed),
        });
        return;
      }
      const created = MutationResultSchema.safeParse(body);
      if (!created.success || created.data.entryId !== id || created.data.outcome !== 'created') {
        retain({ error: this.messages.createUncertain });
        return;
      }
      if (response.headers.get('idempotent-replayed') === 'true') {
        const currentResponse = await this.send(`/api/v1/trackers/${trackerId}/entries/${id}`);
        if (currentResponse.status === 404) {
          retain({ createConflict: true, error: this.messages.needsReview });
          return;
        }
        if (!currentResponse.ok) {
          retain({ error: this.messages.createUncertain });
          return;
        }
        const current = GenericEntrySchema.safeParse(await currentResponse.json());
        if (!current.success || current.data.version !== created.data.resultingVersion) {
          retain({ createConflict: true, error: this.messages.needsReview });
          return;
        }
      }
      this.pending.forget(trackerId, id, 'create');
      this.set({
        operationId: null,
        createConflict: false,
        reconciliation: null,
        confirmedBoundary: null,
        form: this.freshForm(),
      });
      this.refreshDashboard();
      this.completeSave(this.messages.saved);
      await this.loadEntries();
    } catch {
      retain({ error: this.messages.createUncertainNetwork });
    } finally {
      release();
      this.set({ draftSaving: false });
    }
  }

  async checkSavedReading(): Promise<void> {
    const { operationId, draftTrackerId: trackerId } = this.state;
    if (!operationId || !trackerId) {
      this.set({ error: this.messages.noPendingSave });
      return;
    }
    this.set({ reconciling: true, reconciliation: null });
    try {
      const response = await this.send(`/api/v1/trackers/${trackerId}/entries/${operationId}`);
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 404) {
        this.set({ reconciliation: { kind: 'unavailable' }, error: null });
        return;
      }
      if (!response.ok) {
        this.set({ error: this.problemMessage(body) ?? this.messages.checkFailed });
        return;
      }
      const saved = GenericEntrySchema.safeParse(body);
      if (!saved.success || saved.data.id !== operationId) {
        this.set({ error: this.messages.checkUnverified });
        return;
      }
      this.rememberSession(saved.data);
      this.set({ reconciliation: { kind: 'saved', entry: saved.data }, error: null });
    } catch {
      this.set({ error: this.messages.checkUnreachable });
    } finally {
      this.set({ reconciling: false });
    }
  }

  private releaseReconciledCreate(): void {
    const { draftTrackerId: trackerId, operationId } = this.state;
    if (trackerId && operationId) {
      this.pending.forget(trackerId, operationId, 'create');
    }
  }

  editReconciledReading(): void {
    const { reconciliation } = this.state;
    if (reconciliation?.kind !== 'saved') {
      return;
    }
    this.releaseReconciledCreate();
    this.set({
      editing: reconciliation.entry,
      editingTime: false,
      operationId: null,
      createConflict: false,
      reconciliation: null,
      error: null,
      success: this.messages.reconciledEdit,
    });
  }

  startNewReading(): void {
    if (!this.state.reconciliation) {
      return;
    }
    this.releaseReconciledCreate();
    this.set({
      operationId: null,
      createConflict: false,
      reconciliation: null,
      error: null,
      success: this.messages.reconciledNew,
    });
  }

  /** Asks before replacing unsaved form values; true when there is nothing to lose. */
  private async confirmDiscard(reason: DiscardReason): Promise<boolean> {
    const { form, editing, editingTime } = this.state;
    if (
      !this.adapter.isDirty(
        form,
        editing,
        editingTime,
        editing?.originalTimezone ?? null,
        this.locale,
      )
    ) {
      return true;
    }
    return this.ports.confirm({ kind: 'discard', reason, editing });
  }

  /**
   * Opens an entry, of any recordable tracker, in the single draft; asks first if
   * that discards unsaved values. A draft with an uncertain save keeps its tracker.
   */
  async beginEdit(entry: GenericEntry): Promise<void> {
    if (!this.canMutate(entry.trackerId)) return;
    const adapter = this.draftAdapterFor(entry);
    if (!adapter) {
      return;
    }
    if (!(await this.confirmDiscard('edit'))) {
      return;
    }
    this.set({
      ...this.draftTrackerPatch(entry.trackerId),
      editing: entry,
      editingTime: false,
      conflictCurrent: null,
      confirmedBoundary: null,
      // A correction is read and resolved in the entry's original zone.
      form: adapter.formForEntry(entry, entry.originalTimezone, this.locale),
      error: null,
      success: null,
      notice: null,
      sheetOpen: true,
    });
  }

  async cancelEdit(): Promise<boolean> {
    if (this.state.updatePending) return false;
    if (!(await this.confirmDiscard('cancel-edit'))) {
      return false;
    }
    this.set({
      editing: null,
      editingTime: false,
      conflictCurrent: null,
      form: this.freshForm(),
      confirmedBoundary: null,
      error: null,
    });
    return true;
  }

  /** Deletes after confirmation. Locks only this entry's envelope, never the draft's. */
  async deleteEntry(entry: GenericEntry): Promise<boolean> {
    if (!this.canMutate(entry.trackerId)) return false;
    const trackerId = this.state.trackers.find((item) => item.id === entry.trackerId)?.id;
    const kindMessages = this.adapterFor(entry.trackerId)?.messages;
    const messages = kindMessages ? uiMessages(kindMessages) : this.messages;
    if (!trackerId) {
      this.set({ notice: { tone: 'error', message: messages.notReady } });
      return false;
    }
    if (!(await this.ports.confirm({ kind: 'delete', entry }))) {
      return false;
    }
    this.set({ notice: null, deletesInFlight: this.state.deletesInFlight + 1 });
    const mutation =
      this.pending.get(trackerId, entry.id, 'delete', entry.version) ??
      EntryMutationSchema.parse({
        mutationId: this.ports.randomUUID(),
        entityId: entry.id,
        operation: 'delete',
        baseVersion: entry.version,
        payload: null,
      });
    const release = this.acquire(trackerId, mutation);
    if (!release) {
      this.set({
        deletesInFlight: this.state.deletesInFlight - 1,
        notice: { tone: 'error', message: messages.locked },
      });
      return false;
    }
    const fail = (message: UiMessage) => {
      this.set({ notice: { tone: 'error', message } });
      return false;
    };
    try {
      this.pending.remember(trackerId, mutation);
      const response = await this.send(`/api/v1/trackers/${trackerId}/entries/${entry.id}`, {
        method: 'DELETE',
        headers: JSON_HEADERS,
        body: JSON.stringify(mutation),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 409) {
        this.pending.forget(trackerId, entry.id, 'delete', entry.version);
        const conflict = GenericVersionConflictSchema.safeParse(body);
        if (conflict.success && conflict.data.current) {
          this.rememberSession(conflict.data.current);
          this.set({
            conflictCurrent: conflict.data.current,
            notice: {
              tone: 'error',
              message: messages.deleteConflict,
              offerCurrentVersion: true,
            },
          });
          return false;
        }
      }
      if (!response.ok) {
        if (response.status < 500) {
          this.pending.forget(trackerId, entry.id, 'delete', entry.version);
        }
        return fail(this.problemMessage(body, messages) ?? messages.deleteFailed);
      }
      const result = MutationResultSchema.safeParse(body);
      if (
        !result.success ||
        result.data.entryId !== entry.id ||
        result.data.outcome !== 'deleted'
      ) {
        return fail(messages.deleteUncertain);
      }
      this.pending.forget(trackerId, entry.id, 'delete', entry.version);
      if (this.state.editing?.id === entry.id) {
        this.set({ editing: null, editingTime: false, form: this.freshForm() });
      }
      this.refreshDashboard();
      this.set({ notice: { tone: 'success', message: messages.deleted } });
      await this.loadEntries();
      return true;
    } catch {
      return fail(messages.deleteUncertain);
    } finally {
      release();
      this.set({ deletesInFlight: this.state.deletesInFlight - 1 });
    }
  }

  async loadCurrentVersion(): Promise<void> {
    const { conflictCurrent } = this.state;
    const adapter = conflictCurrent && this.draftAdapterFor(conflictCurrent);
    if (!conflictCurrent || !adapter) {
      return;
    }
    // Inside an edit conflict this is the explicit resolution of that conflict; elsewhere
    // (after a delete conflict) it must not silently replace an unrelated draft.
    if (
      this.state.editing?.id !== conflictCurrent.id &&
      !(await this.confirmDiscard('load-current'))
    ) {
      return;
    }
    this.set({
      ...this.draftTrackerPatch(conflictCurrent.trackerId),
      editing: conflictCurrent,
      editingTime: false,
      form: adapter.formForEntry(conflictCurrent, conflictCurrent.originalTimezone, this.locale),
      conflictCurrent: null,
      error: null,
      notice: null,
      sheetOpen: true,
    });
  }

  /**
   * Lists another tracker and moves the single draft to it, asking first if that
   * discards unsaved values. A draft with a running or uncertain envelope keeps its
   * tracker, so the retained envelope can still be retried unchanged.
   */
  async selectTracker(trackerId: string): Promise<boolean> {
    const { selectedTrackerId, draftTrackerId, trackers } = this.state;
    if (trackerId === selectedTrackerId && trackerId === draftTrackerId) {
      return true;
    }
    const tracker = trackers.find((item) => item.id === trackerId);
    const adapter = tracker?.archivedAt === null ? this.options.adapters[tracker.kind] : undefined;
    if (!adapter) {
      return false;
    }
    if (trackerId !== draftTrackerId) {
      if (this.draftHeld || !(await this.confirmDiscard('switch-tracker')) || this.draftHeld) {
        return false;
      }
      this.set({
        ...this.draftTrackerPatch(trackerId),
        editing: null,
        editingTime: false,
        conflictCurrent: null,
        reconciliation: null,
        createConflict: false,
        error: null,
        success: null,
        form: { ...adapter.emptyForm(), measuredAtLocal: this.nowLocal() },
      });
    }
    this.set({ selectedTrackerId: trackerId });
    return true;
  }

  private canMutate(trackerId: string): boolean {
    const tracker = this.state.trackers.find((item) => item.id === trackerId);
    if (!tracker || tracker.archivedAt !== null) {
      this.set({
        notice: { tone: 'error', message: uiMessage('diary.archivedReadOnly') },
      });
      return false;
    }
    return true;
  }

  async filterHistory(trackerId: string | null): Promise<void> {
    if (trackerId !== null && !this.state.trackers.some((tracker) => tracker.id === trackerId)) {
      this.set({
        historyError: {
          message: uiMessage('diary.trackerUnavailable'),
          sessionExpired: false,
        },
      });
      return;
    }
    this.set({ historyTrackerId: trackerId });
    this.resetEntries();
    await this.loadEntries();
  }

  /**
   * Creates an entry without touching the single draft, as a one-tap event will.
   * It locks only its own tracker and entry, so it proceeds while another
   * tracker's save is uncertain. Pass the returned `entityId` to retry an
   * uncertain outcome with the identical envelope.
   */
  async recordEntry(trackerId: string, form: DraftForm, entityId?: string): Promise<DirectResult> {
    const { deviceTimeZone, trackers } = this.state;
    const tracker = trackers.find((item) => item.id === trackerId);
    const adapter = tracker?.archivedAt === null ? this.options.adapters[tracker.kind] : undefined;
    if (!deviceTimeZone || !adapter) {
      return { outcome: 'unavailable', entityId: null, message: null };
    }
    const messages = uiMessages(adapter.messages);
    const id = entityId ?? this.ports.randomUUID();
    const mutation =
      this.pending.get(trackerId, id, 'create') ??
      adapter.createMutation(form, id, this.ports.randomUUID(), deviceTimeZone, this.uiLocale);
    if (!mutation) {
      return {
        outcome: 'invalid',
        entityId: null,
        message: this.invalidValues(adapter, form, this.uiLocale),
      };
    }
    const release = this.acquire(trackerId, mutation);
    if (!release) {
      return { outcome: 'locked', entityId: id, message: messages.locked };
    }
    const uncertain = (message: UiMessage): DirectResult => {
      this.pending.remember(trackerId, mutation);
      return { outcome: 'uncertain', entityId: id, message };
    };
    try {
      const response = await this.send(`/api/v1/trackers/${trackerId}/entries`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify(mutation),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = this.problemMessage(body, messages) ?? messages.createFailed;
        // After an uncertain attempt a rejection does not prove the entry is absent.
        if (response.status >= 500 || entityId !== undefined) {
          return uncertain(message);
        }
        this.pending.forget(trackerId, id, 'create');
        return { outcome: 'rejected', entityId: id, message };
      }
      const created = MutationResultSchema.safeParse(body);
      if (!created.success || created.data.entryId !== id || created.data.outcome !== 'created') {
        return uncertain(messages.createUncertain);
      }
      this.pending.forget(trackerId, id, 'create');
      this.refreshDashboard();
      if (trackerId === this.state.selectedTrackerId) {
        await this.loadEntries();
      }
      return { outcome: 'created', entityId: id, message: messages.saved };
    } catch {
      return uncertain(messages.createUncertainNetwork);
    } finally {
      release();
    }
  }
}
