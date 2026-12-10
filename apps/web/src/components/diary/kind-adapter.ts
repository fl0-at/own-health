import type { EntryMutation, GenericEntry, GenericTracker } from '@ownhealth/contracts';
import type { TrackerKind } from '@ownhealth/domain';

import type { MessageKey } from '../i18n/ui-message';

export interface DraftForm {
  readonly measuredAtLocal: string;
}

export interface KindMessages {
  readonly notReady: MessageKey;
  readonly trackerNotInitialized: MessageKey;
  readonly setupFailed: MessageKey;
  readonly setupUnreachable: MessageKey;
  readonly invalidValues: MessageKey;
  readonly locked: MessageKey;
  readonly versionConflictProblem: MessageKey;
  readonly needsReview: MessageKey;
  readonly saved: MessageKey;
  readonly createSessionExpired: MessageKey;
  readonly createFailed: MessageKey;
  readonly createUncertain: MessageKey;
  readonly createUncertainNetwork: MessageKey;
  readonly updated: MessageKey;
  readonly updateConflict: MessageKey;
  readonly updateSessionExpired: MessageKey;
  readonly updateFailed: MessageKey;
  readonly updateUnverified: MessageKey;
  readonly updateUncertain: MessageKey;
  readonly noPendingSave: MessageKey;
  readonly checkFailed: MessageKey;
  readonly checkUnverified: MessageKey;
  readonly checkUnreachable: MessageKey;
  readonly reconciledEdit: MessageKey;
  readonly reconciledNew: MessageKey;
  readonly deleted: MessageKey;
  readonly deleteConflict: MessageKey;
  readonly deleteFailed: MessageKey;
  readonly deleteUncertain: MessageKey;
}

/**
 * Kind conversion and validation, independent of React and transport. `locale` is the
 * language the draft is written in (the UI language when it was typed or prefilled):
 * decimals are typed and prefilled in its format, and the mutations always carry
 * canonical values.
 */
export interface KindAdapter<F extends DraftForm = DraftForm> {
  readonly kind: TrackerKind;
  readonly messages: KindMessages;
  emptyForm(): F;
  formForEntry(entry: GenericEntry, timeZone: string, locale: string): F;
  /** Rewrites locale-formatted fields from `from` to `to`; omit when there are none. */
  relocalizeForm?(form: F, from: string, to: string): F;
  isDirty(
    form: F,
    editing: GenericEntry | null,
    editingTime: boolean,
    timeZone: string | null,
    locale: string,
  ): boolean;
  boundarySignature(form: F, locale: string, tracker?: GenericTracker): string | null;
  resetsBoundaryConfirmation(field: string): boolean;
  /** Why the form values cannot be saved; defaults to `messages.invalidValues`. */
  invalidValues?(form: F, locale: string): MessageKey;
  createMutation(
    form: F,
    entityId: string,
    mutationId: string,
    timeZone: string,
    locale: string,
  ): EntryMutation | null;
  updateMutation(
    form: F,
    editing: GenericEntry,
    editingTime: boolean,
    timeZone: string,
    measurementSessionId: string | null,
    mutationId: string,
    locale: string,
  ): EntryMutation | null;
}

export type KindAdapters = Partial<Record<TrackerKind, KindAdapter>>;
