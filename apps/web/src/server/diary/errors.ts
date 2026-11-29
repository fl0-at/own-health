import type { ProblemCode } from '@ownhealth/contracts';

export class DiaryServiceError extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly status: number,
  ) {
    super(code);
    this.name = 'DiaryServiceError';
  }
}
