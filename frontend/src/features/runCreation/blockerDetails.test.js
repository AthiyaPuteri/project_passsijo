// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createApiError } from '../../services/errorNormalizer.js';
import { classifyRunFailure } from './newRunModel.js';

/**
 * RUN-11 (Batch 15d): a CHARACTERIZATION of where the blocker details of RUN_RESET_BLOCKED are lost, with the shared error normalizer as it is (it is not changed by this batch). It documents the boundary a later decision must start from:
 *  - the backend sends `details` as `[{ blocker, count }]` [backend code, not the OpenAPI]; the OpenAPI `Error.details` items are `{ location, field, issue, message }`;
 *  - the normalizer keeps only entries that have a field, an issue or a message, and only primitive values of an object: `{ blocker, count }` has none of them and is dropped;
 *  - the new-run model ignores `details` altogether, so no figure can reach the screen from either shape.
 */
const envelope = (details, code = 'RUN_RESET_BLOCKED') => ({ error: { code, message: 'Finish or cancel open orders, transfers and settlements before resetting.', details, requestId: '9f1c1d2e-0000-4000-8000-000000000001' } });
const apiError = (details, code) => createApiError({ status: 409, json: envelope(details, code), method: 'POST', headers: { get: () => null } });

describe('RUN-11: what the shared normalizer does with the details of RUN_RESET_BLOCKED', () => {
  it('the backend shape [{ blocker, count }] is dropped entirely: no field error, no value (nothing about counts or names survives)', () => {
    const error = apiError([{ blocker: 'OPEN_ORDERS', count: 2 }, { blocker: 'UNSETTLED_FILLS', count: 1 }]);
    expect(error).toMatchObject({ status: 409, code: 'RUN_RESET_BLOCKED' });
    expect(error.details).toEqual({ kind: 'array', fieldErrors: [], values: {} });
    expect(JSON.stringify(error)).not.toMatch(/OPEN_ORDERS|UNSETTLED_FILLS|count/);
  });

  it('a null count, a zero count and a missing count are all dropped the same way: no null is read as zero, because nothing is read', () => {
    for (const details of [[{ blocker: 'OPEN_ORDERS', count: null }], [{ blocker: 'OPEN_ORDERS', count: 0 }], [{ blocker: 'OPEN_ORDERS' }]]) {
      expect(apiError(details).details.fieldErrors).toEqual([]);
    }
  });

  it('entries that follow the OpenAPI Error schema ARE kept by the normalizer as it is (this is the no-code-change path, if the backend ever sends the blockers that way)', () => {
    const error = apiError([{ location: 'body', field: 'OPEN_ORDERS', issue: 'RUN_RESET_BLOCKER', message: '2 order terbuka' }]);
    expect(error.details.fieldErrors).toEqual([{ location: 'body', field: 'OPEN_ORDERS', issue: 'RUN_RESET_BLOCKER', message: '2 order terbuka' }]);
  });

  it('an object `details` keeps only primitive values and drops nested ones: a nested blockers list would not survive either', () => {
    const error = apiError({ blockers: [{ blocker: 'OPEN_ORDERS', count: 2 }], total: 2, note: 'x' });
    expect(error.details.kind).toBe('object');
    expect(error.details.values).toEqual({ total: 2, note: 'x' });
  });

  it('the normalizer is not specific to this code: a field-level validation error keeps its entries, so the drop is about the SHAPE, not about run resets', () => {
    const error = apiError([{ location: 'body', field: 'currentPaperRunId', issue: 'INVALID', message: 'must be a positive integer' }], 'VALIDATION_FAILED');
    expect(error.details.fieldErrors).toHaveLength(1);
  });

  it('the new-run model never reads `details`: the outcome is the same, generic and figure-free, for the backend shape, the schema shape, and no details at all', () => {
    const outcomes = [
      apiError([{ blocker: 'OPEN_ORDERS', count: 2 }]),
      apiError([{ location: 'body', field: 'OPEN_ORDERS', issue: 'RUN_RESET_BLOCKER', message: '2 order terbuka' }]),
      apiError(undefined),
      apiError(null),
    ].map((error) => classifyRunFailure(error));
    for (const outcome of outcomes) expect(outcome).toMatchObject({ kind: 'REJECTED', category: 'BLOCKED', code: 'RUN_RESET_BLOCKED' });
    expect(new Set(outcomes.map((outcome) => JSON.stringify({ ...outcome, requestId: null }))).size).toBe(1);
    expect(JSON.stringify(outcomes)).not.toMatch(/OPEN_ORDERS|2 order|count/);
  });
});
