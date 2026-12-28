// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createTransferRecoveryApi } from './transferApi.js';

const KEY = '3f0f6d0e-6a55-4b8e-9a55-0c2f6f3f7a11';
const REQUEST = Object.freeze({ accountId: 1, paperRunId: 2, direction: 'TOP_UP', amount: '250000.00' });
const TRANSFER = { transferId: 9, direction: 'TOP_UP', amount: '250000.00', status: 'COMPLETED', createdAt: '2026-12-28T03:00:00Z', completedAt: '2026-12-28T03:00:00Z', accountId: 1, paperRunId: 2 };
const receipt = (over = {}) => ({ operation: 'TOP_UP', idempotencyKey: KEY, outcome: 'COMPLETED', httpStatus: 201, response: TRANSFER, resourceType: 'paper_transfer', resourceKey: '9', completedAt: '2026-12-28T03:00:00Z', ...over });
const answering = (data) => {
  const get = vi.fn(async () => ({ data }));
  return { get, api: createTransferRecoveryApi({ get }) };
};

describe('the receipt of a transfer whose answer was lost', () => {
  it('is asked for by key and operation, and gives the transfer or the refusal', async () => {
    const { get, api } = answering(receipt());
    await expect(api.getReceipt({ key: KEY, request: REQUEST, generation: 4 })).resolves.toMatchObject({ outcome: 'COMPLETED', transfer: { transferId: 9, amount: '250000.00' } });
    expect(get).toHaveBeenCalledWith(`/requests/${KEY}`, { query: { operation: 'TOP_UP' }, signal: undefined, generation: 4 });
    const refused = answering(receipt({ outcome: 'REJECTED', httpStatus: 409, response: { error: { code: 'TOP_UP_LIMIT_REACHED', message: 'x' } }, resourceKey: null }));
    await expect(refused.api.getReceipt({ key: KEY, request: REQUEST })).resolves.toEqual({ outcome: 'REJECTED', httpStatus: 409, code: 'TOP_UP_LIMIT_REACHED' });
  });

  it.each([
    ['nothing', null],
    ['another operation', receipt({ operation: 'WITHDRAW' })],
    ['another key', receipt({ idempotencyKey: '8a1b6d0e-6a55-4b8e-9a55-0c2f6f3f7a22' })],
    ['another amount', receipt({ response: { ...TRANSFER, amount: '1.00' } })],
    ['another transfer than its answer', receipt({ resourceKey: '10' })],
    ['a refusal without a code', receipt({ outcome: 'REJECTED', httpStatus: 409, response: {} })],
    ['an outcome that is not known', receipt({ outcome: 'PENDING' })],
  ])('a receipt about %s is not believed', async (_name, data) => {
    await expect(answering(data).api.getReceipt({ key: KEY, request: REQUEST })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('asks nothing for a key or a request that is not valid', async () => {
    const { get, api } = answering(receipt());
    await expect(api.getReceipt({ key: 'x', request: REQUEST })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    await expect(api.getReceipt({ key: KEY, request: { ...REQUEST, amount: '0.00' } })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(get).not.toHaveBeenCalled();
  });
});
