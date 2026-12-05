import { EntryMutationSchema } from '@ownhealth/contracts';
import { describe, expect, it } from 'vitest';

import { PendingMutations } from './pending-mutations';

const firstId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
const mutationId = '33333333-3333-4333-8333-333333333333';
const secondMutationId = '44444444-4444-4444-8444-444444444444';

describe('pending mutations', () => {
  it('retains independent tracker and entry envelopes until each is resolved', () => {
    const pending = new PendingMutations();
    const first = EntryMutationSchema.parse({
      mutationId,
      entityId: firstId,
      operation: 'delete',
      baseVersion: 1,
      payload: null,
    });
    const second = EntryMutationSchema.parse({
      mutationId: secondMutationId,
      entityId: secondId,
      operation: 'delete',
      baseVersion: 1,
      payload: null,
    });
    pending.remember(firstId, first);
    pending.remember(secondId, second);

    expect(pending.get(firstId, firstId, 'delete', 1)).toEqual(first);
    expect(pending.get(secondId, secondId, 'delete', 1)).toEqual(second);
    expect(pending.get(secondId, firstId, 'delete', 1)).toBeUndefined();
    pending.forget(secondId, secondId, 'delete', 1);
    expect(pending.get(firstId, firstId, 'delete', 1)).toEqual(first);
  });

  it('preserves delete retry versions and refuses a different envelope for the same key', () => {
    const pending = new PendingMutations();
    const first = EntryMutationSchema.parse({
      mutationId,
      entityId: firstId,
      operation: 'delete',
      baseVersion: 1,
      payload: null,
    });
    pending.remember(firstId, first);
    expect(pending.get(firstId, firstId, 'delete', 2)).toBeUndefined();
    expect(() => pending.remember(firstId, { ...first, mutationId: secondMutationId })).toThrow(
      'A different mutation is already pending for this entry.',
    );
    expect(pending.get(firstId, firstId, 'delete', 1)).toEqual(first);
  });

  it('lets a fake tracker act while another tracker has an uncertain save', () => {
    const pending = new PendingMutations();
    const fakeRegistry = {
      blood_pressure: { trackerId: firstId },
      fake: { trackerId: secondId },
    };
    const first = EntryMutationSchema.parse({
      mutationId,
      entityId: firstId,
      operation: 'delete',
      baseVersion: 1,
      payload: null,
    });
    const other = EntryMutationSchema.parse({
      mutationId: secondMutationId,
      entityId: secondId,
      operation: 'delete',
      baseVersion: 1,
      payload: null,
    });
    pending.remember(fakeRegistry.blood_pressure.trackerId, first);
    const finishOther = pending.acquire(fakeRegistry.fake.trackerId, other);
    expect(() => pending.acquire(fakeRegistry.fake.trackerId, other)).toThrow('already in flight');
    expect(pending.get(firstId, firstId, 'delete', 1)).toEqual(first);
    finishOther();
    const finishRetry = pending.acquire(firstId, first);
    finishRetry();
  });
});
