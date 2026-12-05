import type { EntryMutation, GenericEntry, GenericTracker } from '@ownhealth/contracts';
import type { TrackerKind } from '@ownhealth/domain';

export interface DraftForm {
  readonly measuredAtLocal: string;
}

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

/** Kind conversion and validation, independent of React and transport. */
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
  boundarySignature(form: F, tracker?: GenericTracker): string | null;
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
  valuesText(entry: GenericEntry): string;
}

export type KindAdapters = Partial<Record<TrackerKind, KindAdapter>>;
