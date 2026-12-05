import type { EntryMutation } from '@ownhealth/contracts';

export class MutationLockedError extends Error {}

/**
 * An uncertain outcome must be retried with the identical envelope. Entries
 * on other trackers are independent and are not locked by that uncertainty.
 */
export class PendingMutations {
  private readonly pending = new Map<string, EntryMutation>();
  private readonly inFlight = new Set<string>();

  private key(trackerId: string, entryId: string): string {
    return `${trackerId}:${entryId}`;
  }

  get(
    trackerId: string,
    entryId: string,
    operation: EntryMutation['operation'],
    version?: number,
  ): EntryMutation | undefined {
    const mutation = this.pending.get(this.key(trackerId, entryId));
    if (
      mutation?.operation !== operation ||
      (operation === 'delete' && mutation.baseVersion !== version)
    ) {
      return undefined;
    }
    return mutation;
  }

  remember(trackerId: string, mutation: EntryMutation): void {
    const key = this.key(trackerId, mutation.entityId);
    const previous = this.pending.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(mutation)) {
      throw new MutationLockedError('A different mutation is already pending for this entry.');
    }
    this.pending.set(key, mutation);
  }

  forget(
    trackerId: string,
    entryId: string,
    operation: EntryMutation['operation'],
    version?: number,
  ): void {
    if (this.get(trackerId, entryId, operation, version)) {
      this.pending.delete(this.key(trackerId, entryId));
    }
  }

  /** Locks this entry while a request is running, independently of other trackers. */
  acquire(trackerId: string, mutation: EntryMutation): () => void {
    const key = this.key(trackerId, mutation.entityId);
    if (this.inFlight.has(key)) {
      throw new MutationLockedError('A mutation is already in flight for this entry.');
    }
    const existing = this.pending.get(key);
    if (existing && JSON.stringify(existing) !== JSON.stringify(mutation)) {
      throw new MutationLockedError('A different mutation is already pending for this entry.');
    }
    this.inFlight.add(key);
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.inFlight.delete(key);
      }
    };
  }
}
