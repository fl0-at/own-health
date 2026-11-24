import type { BloodPressureEntry } from '@ownhealth/contracts';
import type { ProblemCode } from '@ownhealth/contracts';

export class DiaryServiceError extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly status: number,
    readonly current?: BloodPressureEntry,
  ) {
    super(code);
    this.name = 'DiaryServiceError';
  }
}
