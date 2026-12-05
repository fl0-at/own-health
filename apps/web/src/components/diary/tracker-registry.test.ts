import { TRACKER_KINDS } from '@ownhealth/domain';
import { describe, expect, it } from 'vitest';

import { KIND_ADAPTERS } from './diary-provider';
import { TRACKER_WEB_REGISTRY } from './tracker-registry';

describe('web tracker registry', () => {
  it('has a definition for every shared tracker kind', () => {
    for (const kind of TRACKER_KINDS) {
      expect(TRACKER_WEB_REGISTRY[kind]).toBeDefined();
    }
    expect(Object.keys(TRACKER_WEB_REGISTRY)).toHaveLength(TRACKER_KINDS.length);
  });

  it('exposes exactly the kinds the diary can record, each with its own adapter', () => {
    for (const kind of TRACKER_KINDS) {
      const definition = TRACKER_WEB_REGISTRY[kind];
      expect(definition.exposed).toBe(kind in KIND_ADAPTERS);
      if (definition.exposed) {
        expect(definition.adapter.kind).toBe(kind);
        expect(definition.adapter).toBe(KIND_ADAPTERS[kind as keyof typeof KIND_ADAPTERS]);
      }
    }
  });
});
