import { describe, expect, it } from 'vitest';

import { EntryMutationSchema, EntryValuesSchema } from './entries';

const value = {
  kind: 'numeric',
  schemaVersion: 1,
  values: { value: '999999999999.999999' },
};

describe('versioned entry payloads', () => {
  it('accepts exact canonical decimals without converting them', () => {
    expect(EntryValuesSchema.parse(value)).toEqual(value);
  });

  it.each(['-0', '01', '1.0', '1e3', '1000000000000', '0.0000001', 'NaN'])(
    'rejects non-canonical or unrepresentable decimal %s',
    (decimal) => {
      expect(EntryValuesSchema.safeParse({ ...value, values: { value: decimal } }).success).toBe(
        false,
      );
    },
  );

  it('rejects unknown versions, shapes and tracker kinds', () => {
    expect(EntryValuesSchema.safeParse({ ...value, schemaVersion: 2 }).success).toBe(false);
    expect(
      EntryValuesSchema.safeParse({ ...value, values: { value: '1', extra: 1 } }).success,
    ).toBe(false);
    expect(EntryValuesSchema.safeParse({ ...value, kind: 'rating' }).success).toBe(false);
  });
});

describe('mutation envelope', () => {
  const common = {
    mutationId: '4c7f7d9a-3bd2-4c28-9b26-0f8412262b5b',
    entityId: '4c7f7d9a-3bd2-4c28-9b26-0f8412262b5c',
  };
  it('requires a base version for updates and no payload for deletion', () => {
    expect(
      EntryMutationSchema.safeParse({
        ...common,
        operation: 'delete',
        baseVersion: 1,
        payload: null,
      }).success,
    ).toBe(true);
    expect(
      EntryMutationSchema.safeParse({
        ...common,
        operation: 'delete',
        baseVersion: null,
        payload: null,
      }).success,
    ).toBe(false);
    expect(
      EntryMutationSchema.safeParse({
        ...common,
        operation: 'delete',
        baseVersion: 1,
        payload: { data: value },
      }).success,
    ).toBe(false);
  });
});
