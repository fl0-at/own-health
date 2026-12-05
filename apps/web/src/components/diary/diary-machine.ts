import {
  API_V1_PATHS,
  EntryMutationSchema,
  GenericEntryListResponseSchema,
  GenericEntrySchema,
  GenericVersionConflictSchema,
  MutationResultSchema,
  ProblemSchema,
  TrackerListResponseSchema,
  type EntryMutation,
  type GenericEntry,
  type GenericTracker,
} from '@ownhealth/contracts';
import { formatLocalDateTime, type TrackerKind } from '@ownhealth/domain';

import { MutationLockedError, PendingMutations } from './pending-mutations';

/** Form values of the single entry draft. Every kind's form has a local measurement time. */
export interface DraftForm {
  readonly measuredAtLocal: string;
}

/** Complete sentences for one kind; flows never concatenate fragments of these. */
export interface KindMessages {
  readonly notReady: string;
  readonly trackerNotInitialized: string;
  readonly setupFailed: string;
  readonly setupUnreachable: string;
  readonly invalidValues: string;
  readonly locked: string;
  readonly versionConflictProblem: string;
  readonly needsReview: string;
  readonly saved: string;
  readonly createSessionExpired: string;
  readonly createFailed: string;
  readonly createUncertain: string;
  readonly createUncertainNetwork: string;
  readonly updated: string;
  readonly updateConflict: string;
  readonly updateSessionExpired: string;
  readonly updateFailed: string;
  readonly updateUnverified: string;
  readonly updateUncertain: string;
  readonly noPendingSave: string;
  readonly checkFailed: string;
  readonly checkUnverified: string;
  readonly checkUnreachable: string;
  readonly reconciledEdit: string;
  readonly reconciledNew: string;
  readonly deleted: string;
  readonly deleteConflict: string;
  readonly deleteFailed: string;
  readonly deleteUncertain: string;
}

/**
 * Converts between one tracker kind's form, its typed payload and its stored
 * entries. The diary machine stays kind-independent; renderers live elsewhere.
 */
export interface KindAdapter<F extends DraftForm = DraftForm> {
  readonly kind: TrackerKind;
  readonly messages: KindMessages;
  emptyForm(): F;
  formForEntry(entry: GenericEntry, timeZone: string): F;
  isDirty(
    form: F,
    editing: GenericEntry | null,
    editingTime: boolean,
    timeZone: string | null,
  ): boolean;
  /** A signature of values that need an explicit storage-limit confirmation, if any. */
  boundarySignature(form: F): string | null;
  resetsBoundaryConfirmation(field: string): boolean;
  createMutation(
    form: F,
    entityId: string,
    mutationId: string,
    timeZone: string,
  ): EntryMutation | null;
  updateMutation(
    form: F,
    editing: GenericEntry,
    editingTime: boolean,
    timeZone: string,
    measurementSessionId: string | null,
    mutationId: string,
  ): EntryMutation | null;
  /** Exact stored values as one display phrase, e.g. for the delete confirmation. */
  valuesText(entry: GenericEntry): string;
}

export type KindAdapters = Partial<Record<TrackerKind, KindAdapter>>;

/**
 * Tracker-independent user-visible diary text. Kind-specific wording lives in
 * each kind adapter's `messages`, so flow logic never assembles sentences.
 */
export const DIARY_MESSAGES = {
  ambiguousLocalTime: 'That local time occurs twice when clocks change. Choose a different time.',
  nonexistentLocalTime:
    'That local time did not occur when clocks changed. Choose a different time.',
  invalidTimeZone: 'The browser time zone could not be used. Please try again.',
  unauthenticated:
    'Your session expired. The entered values are still here; sign in again and retry.',
  dateRangeTooLarge: 'The selected date range is too large.',
  historySessionExpired: 'Your session expired. Sign in again in a new tab, then retry.',
  historyFailed: 'History could not be loaded. Retry.',
  historyInvalid: 'History could not be read because the server returned an invalid response.',
  historyUnreachable: 'The server could not be reached. History is not shown as empty.',
} as const;

export function isSessionExpiredMessage(message: string): boolean {
  return message.startsWith('Your session expired');
}

export type Reconciliation =
  { readonly kind: 'saved'; readonly entry: GenericEntry } | { readonly kind: 'unavailable' };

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

/** Why the entry list could not be loaded. Never shown as an empty list. */
export interface HistoryError {
  readonly message: string;
  readonly sessionExpired: boolean;
}

export interface DisplayRange {
  readonly fromDate: string;
  readonly throughDate: string;
}

export type DiscardReason = 'edit' | 'cancel-edit' | 'load-current' | 'switch-tracker';

/** Confirmations as data; the React layer renders them with `ConfirmDialog`. */
export type DiaryConfirmRequest =
  | { readonly kind: 'storage-boundary' }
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
  readonly timeZone: string | null;
  readonly trackers: readonly GenericTracker[];
  /** The tracker whose entries are listed. */
  readonly selectedTrackerId: string | null;
  /** The tracker of the single draft; differs from the listed one while editing elsewhere. */
  readonly draftTrackerId: string | null;
  readonly trackerReady: boolean;
  readonly initializing: boolean;
  readonly dashboardRefreshVersion: number;

  readonly form: DraftForm;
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
  readonly error: string | null;
  readonly success: string | null;

  readonly entries: readonly GenericEntry[];
  readonly nextCursor: string | null;
  readonly loadingEntries: boolean;
  readonly historyError: HistoryError | null;

  readonly sheetOpen: boolean;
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
  readonly message: string | null;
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
      trackers: [],
      selectedTrackerId: null,
      draftTrackerId: null,
      trackerReady: false,
      initializing: true,
      dashboardRefreshVersion: 0,
      form: defaultAdapter.emptyForm(),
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

  private get messages(): KindMessages {
    return this.adapter.messages;
  }

  private nowLocal(timeZone: string): string {
    return formatLocalDateTime(this.ports.now(), timeZone);
  }

  private freshForm(): DraftForm {
    const { timeZone } = this.state;
    return {
      ...this.adapter.emptyForm(),
      measuredAtLocal: timeZone ? this.nowLocal(timeZone) : '',
    };
  }

  private send(path: string, init: RequestInit = {}): Promise<Response> {
    return this.ports.fetch(path, { ...init, credentials: 'same-origin', cache: 'no-store' });
  }

  private problemMessage(value: unknown, messages = this.messages): string | null {
    const parsed = ProblemSchema.safeParse(value);
    if (!parsed.success) {
      return null;
    }
    switch (parsed.data.code) {
      case 'ambiguous_local_time':
        return DIARY_MESSAGES.ambiguousLocalTime;
      case 'nonexistent_local_time':
        return DIARY_MESSAGES.nonexistentLocalTime;
      case 'invalid_time_zone':
        return DIARY_MESSAGES.invalidTimeZone;
      case 'tracker_not_initialized':
        return messages.trackerNotInitialized;
      case 'unauthenticated':
        return DIARY_MESSAGES.unauthenticated;
      case 'version_conflict':
        return messages.versionConflictProblem;
      case 'entry_id_conflict':
        return messages.needsReview;
      case 'date_range_too_large':
        return DIARY_MESSAGES.dateRangeTooLarge;
      default:
        return parsed.data.message;
    }
  }

  /** Measurement-session links of known entries; BP list rows do not carry them. */
  sessionIdFor(entryId: string): string | null {
    return this.sessionIds.get(entryId) ?? null;
  }

  setEnvironment(timeZone: string | null, range: DisplayRange | null): void {
    this.range = range;
    if (timeZone !== this.state.timeZone) {
      this.set({ timeZone });
    }
  }

  /** The draft starts at "now" once the display time zone is known. */
  fillDefaultTime(): void {
    const { timeZone, form } = this.state;
    if (timeZone && !form.measuredAtLocal) {
      this.set({ form: { ...form, measuredAtLocal: this.nowLocal(timeZone) } });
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
      this.set({ trackers: result.data.trackers });
      const { kind, builtinKey } = this.options.defaultTracker;
      const tracker = result.data.trackers.find(
        (item) => item.kind === kind && item.builtinKey === builtinKey && item.archivedAt === null,
      );
      if (!tracker) {
        this.set({ error: this.messages.setupFailed });
        return;
      }
      this.set({ selectedTrackerId: tracker.id, draftTrackerId: tracker.id, trackerReady: true });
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
    const { timeZone, selectedTrackerId } = this.state;
    const range = this.range;
    if (!timeZone || !range || !selectedTrackerId) {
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
      trackerId: selectedTrackerId,
    });
    if (cursor) {
      query.set('cursor', cursor);
    }
    try {
      const response = await this.send(`${API_V1_PATHS.entries}?${query.toString()}`);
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
          failHistory({ message: DIARY_MESSAGES.historySessionExpired, sessionExpired: true });
          return;
        }
        failHistory({
          message: this.problemMessage(body) ?? DIARY_MESSAGES.historyFailed,
          sessionExpired: false,
        });
        return;
      }
      const result = GenericEntryListResponseSchema.safeParse(await response.json());
      if (!isCurrent()) {
        return;
      }
      if (!result.success) {
        failHistory({ message: DIARY_MESSAGES.historyInvalid, sessionExpired: false });
        return;
      }
      for (const entry of result.data.entries) {
        this.sessionIds.set(entry.id, entry.measurementSessionId);
      }
      this.set({
        entries: replace ? result.data.entries : [...this.state.entries, ...result.data.entries],
        nextCursor: result.data.nextCursor,
      });
    } catch {
      if (isCurrent()) {
        failHistory({ message: DIARY_MESSAGES.historyUnreachable, sessionExpired: false });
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

  setEditingTime(value: boolean): void {
    this.set({ editingTime: value });
  }

  openSheet(): void {
    this.set({ notice: null, sheetOpen: true });
  }

  closeSheet(): void {
    this.set({ sheetOpen: false });
  }

  dismissNotice(): void {
    this.set({ notice: null });
  }

  // A completed save closes the sheet; its confirmation moves to the page.
  private completeSave(message: string): void {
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
    const { trackerReady, timeZone, draftTrackerId: trackerId } = this.state;
    if (!trackerReady || !timeZone || !trackerId) {
      this.set({ error: this.messages.notReady });
      return;
    }

    const boundarySignature = this.adapter.boundarySignature(this.state.form);
    if (boundarySignature !== null && this.state.confirmedBoundary !== boundarySignature) {
      if (!(await this.ports.confirm({ kind: 'storage-boundary' }))) {
        return;
      }
      this.set({ confirmedBoundary: boundarySignature });
    }

    const { editing } = this.state;
    if (editing) {
      await this.submitUpdate(trackerId, editing, timeZone);
    } else {
      await this.submitCreate(trackerId, timeZone);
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

  private async submitUpdate(
    trackerId: string,
    editing: GenericEntry,
    timeZone: string,
  ): Promise<void> {
    const proposed = this.adapter.updateMutation(
      this.state.form,
      editing,
      this.state.editingTime,
      timeZone,
      this.sessionIds.get(editing.id) ?? editing.measurementSessionId,
      this.ports.randomUUID(),
    );
    if (!proposed) {
      this.set({ error: this.messages.invalidValues });
      return;
    }
    const mutation = this.pending.get(trackerId, editing.id, 'update') ?? proposed;
    this.set({ draftSaving: true });
    const release = this.acquire(trackerId, mutation);
    if (!release) {
      this.set({ draftSaving: false, error: this.messages.locked });
      return;
    }
    const uncertain = (error: string) => {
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
        form: { ...this.adapter.emptyForm(), measuredAtLocal: this.nowLocal(timeZone) },
      });
      await this.loadEntries();
    } catch {
      uncertain(this.messages.updateUncertain);
    } finally {
      release();
      this.set({ draftSaving: false });
    }
  }

  private async submitCreate(trackerId: string, timeZone: string): Promise<void> {
    const { operationId } = this.state;
    const id = operationId ?? this.ports.randomUUID();
    const proposed = this.adapter.createMutation(
      this.state.form,
      id,
      this.ports.randomUUID(),
      timeZone,
    );
    if (!proposed) {
      this.set({ error: this.messages.invalidValues });
      return;
    }
    const mutation = this.pending.get(trackerId, id, 'create') ?? proposed;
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
        const parsedProblem = ProblemSchema.safeParse(body);
        const idConflict = parsedProblem.success && parsedProblem.data.code === 'entry_id_conflict';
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
        form: { ...this.adapter.emptyForm(), measuredAtLocal: this.nowLocal(timeZone) },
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
    const { form, editing, editingTime, timeZone } = this.state;
    if (!this.adapter.isDirty(form, editing, editingTime, timeZone)) {
      return true;
    }
    return this.ports.confirm({ kind: 'discard', reason, editing });
  }

  /**
   * Opens an entry, of any recordable tracker, in the single draft; asks first if
   * that discards unsaved values. A draft with an uncertain save keeps its tracker.
   */
  async beginEdit(entry: GenericEntry): Promise<void> {
    const { timeZone } = this.state;
    const adapter = this.draftAdapterFor(entry);
    if (!timeZone || !adapter) {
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
      form: adapter.formForEntry(entry, timeZone),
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
      error: null,
    });
    return true;
  }

  /** Deletes after confirmation. Locks only this entry's envelope, never the draft's. */
  async deleteEntry(entry: GenericEntry): Promise<boolean> {
    const trackerId = this.state.trackers.find((item) => item.id === entry.trackerId)?.id;
    const messages = this.adapterFor(entry.trackerId)?.messages ?? this.messages;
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
    const fail = (message: string) => {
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
    const { conflictCurrent, timeZone } = this.state;
    const adapter = conflictCurrent && this.draftAdapterFor(conflictCurrent);
    if (!conflictCurrent || !timeZone || !adapter) {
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
      form: adapter.formForEntry(conflictCurrent, timeZone),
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
      const { timeZone } = this.state;
      this.set({
        ...this.draftTrackerPatch(trackerId),
        editing: null,
        editingTime: false,
        conflictCurrent: null,
        reconciliation: null,
        createConflict: false,
        error: null,
        success: null,
        form: { ...adapter.emptyForm(), measuredAtLocal: timeZone ? this.nowLocal(timeZone) : '' },
      });
    }
    this.set({ selectedTrackerId: trackerId });
    this.resetEntries();
    await this.loadEntries();
    return true;
  }

  /**
   * Creates an entry without touching the single draft, as a one-tap event will.
   * It locks only its own tracker and entry, so it proceeds while another
   * tracker's save is uncertain. Pass the returned `entityId` to retry an
   * uncertain outcome with the identical envelope.
   */
  async recordEntry(trackerId: string, form: DraftForm, entityId?: string): Promise<DirectResult> {
    const { timeZone, trackers } = this.state;
    const tracker = trackers.find((item) => item.id === trackerId);
    const adapter = tracker?.archivedAt === null ? this.options.adapters[tracker.kind] : undefined;
    if (!timeZone || !adapter) {
      return { outcome: 'unavailable', entityId: null, message: null };
    }
    const { messages } = adapter;
    const id = entityId ?? this.ports.randomUUID();
    const mutation =
      this.pending.get(trackerId, id, 'create') ??
      adapter.createMutation(form, id, this.ports.randomUUID(), timeZone);
    if (!mutation) {
      return { outcome: 'invalid', entityId: null, message: messages.invalidValues };
    }
    const release = this.acquire(trackerId, mutation);
    if (!release) {
      return { outcome: 'locked', entityId: id, message: messages.locked };
    }
    const uncertain = (message: string): DirectResult => {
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
