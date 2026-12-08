import { describe, expect, it } from 'vitest';

import { formatLocalDateSpan } from './format';

describe('formatLocalDateSpan', () => {
  it('uses plain spaces around the range dash so server and browser text match', () => {
    expect(formatLocalDateSpan('2026-11-09', '2026-12-08', 'en')).toBe('Nov 9 – Dec 8, 2026');
    expect(formatLocalDateSpan('2026-11-09', '2026-12-08', 'de')).toBe('9. Nov. – 8. Dez. 2026');
  });
});
