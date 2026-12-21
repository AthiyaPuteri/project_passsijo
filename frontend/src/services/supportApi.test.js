// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from './appError.js';
import { createSupportApi } from './supportApi.js';

const supportCase = (extra = {}) => ({ caseId: 3, caseNumber: 'SUP-20261203-7KQ2MX', subject: 'Order saya', category: 'TRADING', priority: 'NORMAL', status: 'OPEN', orderId: null, paperTransferId: null, openedAt: '2026-12-03T01:00:00Z', firstResponseDueAt: null, firstRespondedAt: null, resolvedAt: null, ...extra });
const transportOf = (data) => ({ get: vi.fn(async () => ({ data })) });
const code = (promise) => promise.then(() => null, (error) => error.code);

describe('the Support read service', () => {
  it('needs a read transport, and OFFERS no write: only listCases and getCase, and nothing that posts', () => {
    expect(() => createSupportApi(null)).toThrow(TypeError);
    expect(() => createSupportApi({})).toThrow(TypeError);
    const api = createSupportApi(transportOf({}));
    expect(Object.keys(api).sort()).toEqual(['getCase', 'listCases']);
    const transport = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
    createSupportApi(transport);
    expect(transport.post).not.toHaveBeenCalled();
  });

  it('listCases asks for exactly page and pageSize (no search, sort or filter) and returns the page with the server\'s total', async () => {
    const transport = transportOf({ data: [supportCase()], page: 2, pageSize: 10, total: 11 });
    const signal = new AbortController().signal;
    const answer = await createSupportApi(transport).listCases({ page: 2, pageSize: 10, signal });
    expect(transport.get).toHaveBeenCalledWith('/support/cases', { signal, query: { page: 2, pageSize: 10 } });
    expect(answer).toMatchObject({ page: 2, pageSize: 10, total: 11 });
  });

  it('listCases defaults to page 1 and pageSize 20 (the contract\'s defaults)', async () => {
    const transport = transportOf({ data: [], page: 1, pageSize: 20, total: 0 });
    await createSupportApi(transport).listCases();
    expect(transport.get.mock.calls[0][1].query).toEqual({ page: 1, pageSize: 20 });
  });

  it('an answer about ANOTHER page is INVALID_RESPONSE (it would be shown on a page it is not about)', async () => {
    expect(await code(createSupportApi(transportOf({ data: [], page: 1, pageSize: 10, total: 0 })).listCases({ page: 2, pageSize: 10 }))).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it.each([[0, 10], [-1, 10], [1.5, 10], ['1', 10], [1, 0], [1, 101], [1, 2.5], [2 ** 60, 10]])('listCases(page %j, pageSize %j) is INVALID_REQUEST and sends NOTHING', async (page, pageSize) => {
    const transport = transportOf({});
    expect(await code(createSupportApi(transport).listCases({ page, pageSize }))).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(transport.get).not.toHaveBeenCalled();
  });

  it('getCase reads /support/cases/{id} with its messages', async () => {
    const transport = transportOf(supportCase({ messages: [{ messageId: 1, authorType: 'CUSTOMER', body: 'Halo', createdAt: '2026-12-03T01:00:00Z' }] }));
    const answer = await createSupportApi(transport).getCase({ caseId: 3 });
    expect(transport.get.mock.calls[0][0]).toBe('/support/cases/3');
    expect(answer.messages).toHaveLength(1);
  });

  it('an answer about ANOTHER case is INVALID_RESPONSE; a case without messages is INVALID_RESPONSE', async () => {
    expect(await code(createSupportApi(transportOf(supportCase({ caseId: 4, messages: [] }))).getCase({ caseId: 3 }))).toBe(ERROR_CODES.INVALID_RESPONSE);
    expect(await code(createSupportApi(transportOf(supportCase())).getCase({ caseId: 3 }))).toBe(ERROR_CODES.INVALID_RESPONSE);
  });

  it.each([0, -1, 1.5, '3', null, undefined, 2 ** 60, NaN])('getCase(%j) is INVALID_REQUEST and sends NOTHING (no path is built from it)', async (caseId) => {
    const transport = transportOf({});
    expect(await code(createSupportApi(transport).getCase({ caseId }))).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(transport.get).not.toHaveBeenCalled();
  });

  it('a failure of the transport passes through unchanged (the 404 of a case is the transport\'s AppError)', async () => {
    const failure = Object.assign(new Error('x'), { status: 404, code: 'CASE_NOT_FOUND' });
    const transport = { get: vi.fn(async () => { throw failure; }) };
    await expect(createSupportApi(transport).getCase({ caseId: 3 })).rejects.toBe(failure);
  });
});
