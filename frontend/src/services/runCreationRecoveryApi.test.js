// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { createNewRunMock } from '../test/newRunMock.js';
import { newIdempotencyKey } from '../utils/idempotencyKey.js';
import { buildNewRunRequest } from '../utils/newRunContract.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createAuthTransport } from './authTransport.js';
import { readAuthSnapshot } from './authTransportSetup.js';
import { createHttpClient } from './httpClient.js';
import { createRunCreationApi } from './runCreationApi.js';
import { createRunCreationRecoveryApi } from './runCreationRecoveryApi.js';

/**
 * The new-run RECOVERY service (two reads) against the isolated mock (src/test/newRunMock.js). What it proves: which receipts and account readings the frontend believes. It does not prove the real server's retention or answers (SUB-02, SUB-18, RUN-10).
 */
setupMockServer();

const request = (over = {}) => buildNewRunRequest({ accountId: 1, currentPaperRunId: 2, ...over }).request;
const signIn = (token = 'token-one') => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: token }));
const rejects = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
};

beforeEach(() => {
  resetAuthStoreForTests();
  signIn();
});
afterEach(() => resetAuthStoreForTests());

function world(options = {}) {
  const mock = createNewRunMock(options);
  server.use(...mock.handlers);
  const transport = createAuthTransport({ client: createHttpClient({ baseUrl: 'http://localhost/api/v1' }), getAuth: readAuthSnapshot });
  const reads = Object.freeze({ get: (path, opts = {}) => transport.get(path, { ...opts, auth: 'bearer' }) });
  return { mock, post: createRunCreationApi(transport), recovery: createRunCreationRecoveryApi(reads) };
}
const createOnce = async (w, over = {}) => {
  const k = newIdempotencyKey();
  await w.post.createRun({ request: request(over), idempotencyKey: k });
  return k;
};

describe('getReceipt: GET /requests/{key}?operation=RESET_RUN', () => {
  it('asks with the operation RESET_RUN, the key in the path and the Bearer token, and reads a COMPLETED receipt of THIS request', async () => {
    const w = world();
    const key = await createOnce(w);
    expect(await w.recovery.getReceipt({ key, request: request() })).toMatchObject({ outcome: 'COMPLETED', run: { accountId: 1, previousPaperRunId: 2, paperRunId: 3 } });
    const [read] = w.mock.reads;
    expect(read).toMatchObject({ kind: 'receipt', key, operation: 'RESET_RUN' });
    expect(read.headers.authorization).toBe('Bearer token-one');
  });

  it('a stored refusal (RUN_RESET_BLOCKED) is REJECTED with its code; the details (the blockers) are dropped', async () => {
    const w = world({ blockers: { OPEN_ORDERS: 2 } });
    const key = newIdempotencyKey();
    await rejects(w.post.createRun({ request: request(), idempotencyKey: key }));
    const receipt = await w.recovery.getReceipt({ key, request: request() });
    expect(receipt).toEqual({ outcome: 'REJECTED', httpStatus: 409, code: 'RUN_RESET_BLOCKED' });
    expect(JSON.stringify(receipt)).not.toMatch(/OPEN_ORDERS|count/);
  });

  it('no receipt yet (404 REQUEST_NOT_FOUND) is the transport\'s 404, not a result', async () => {
    expect(await rejects(world().recovery.getReceipt({ key: newIdempotencyKey(), request: request() }))).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND' });
  });

  it('a receipt of another user looks the same as none: 404', async () => {
    const w = world();
    const key = await createOnce(w);
    resetAuthStoreForTests();
    signIn('token-other');
    expect(await rejects(w.recovery.getReceipt({ key, request: request() }))).toMatchObject({ status: 404, code: 'REQUEST_NOT_FOUND' });
  });

  it.each([
    ['wrongOperation'], ['wrongKey'], ['badBody'], ['badResource'], ['otherAccount'], ['otherPrevious'], ['status200Rejected'], ['unknownOutcome'],
  ])('a receipt that is %s is INVALID_RESPONSE (it is never believed)', async (variant) => {
    const w = world({ readDirective: ({ kind }) => (kind === 'receipt' ? { receipt: variant } : undefined) });
    const key = await createOnce(w);
    expect(await rejects(w.recovery.getReceipt({ key, request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
  });

  it('a stored refusal with a code nobody knows is read as a refusal (the SERVICE only checks its shape); the MODEL then keeps it uncertain', async () => {
    const w = world({ readDirective: ({ kind }) => (kind === 'receipt' ? { receipt: 'storedRefusalUnknown' } : undefined) });
    const key = await createOnce(w);
    expect(await w.recovery.getReceipt({ key, request: request() })).toEqual({ outcome: 'REJECTED', httpStatus: 409, code: 'SOMETHING_NEW' });
  });

  it('a receipt for another OPERATION with the same key is not a reset receipt (the operation is part of the identity), and nothing is sent', async () => {
    const w = world();
    const key = await createOnce(w);
    const get = vi.fn().mockResolvedValue({ data: { operation: 'CANCEL_ORDER', idempotencyKey: key, outcome: 'COMPLETED', httpStatus: 200, response: {}, resourceKey: '1' } });
    expect(await rejects(createRunCreationRecoveryApi({ get }).getReceipt({ key, request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    expect(get.mock.calls[0][1].query).toEqual({ operation: 'RESET_RUN' });
    expect(w.mock.calls).toHaveLength(1);
  });

  it('refuses before any read: a key that is not a UUID, or a request that is not a new-run request', async () => {
    const w = world();
    expect(await rejects(w.recovery.getReceipt({ key: 'nope', request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(await rejects(w.recovery.getReceipt({ key: newIdempotencyKey(), request: { accountId: 1 } }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(w.mock.reads).toHaveLength(0);
  });

  it('a lost connection is the transport\'s error, passed on', async () => {
    const w = world({ readDirective: () => ({ networkError: true }) });
    expect(await rejects(w.recovery.getReceipt({ key: newIdempotencyKey(), request: request() }))).toMatchObject({ code: ERROR_CODES.NETWORK_ERROR });
  });
});

describe('getRuns: GET /accounts/{accountId}', () => {
  it('reads the account with all its runs as they are now (through the existing portfolio service)', async () => {
    const w = world();
    await createOnce(w);
    const account = await w.recovery.getRuns({ request: request() });
    expect(account.accountId).toBe(1);
    expect(account.runs.map((run) => [run.paperRunId, run.status])).toEqual([[1, 'ARCHIVED'], [2, 'ARCHIVED'], [3, 'ACTIVE']]);
    expect(w.mock.reads.at(-1)).toMatchObject({ kind: 'account', accountId: 1 });
  });

  it('an answer about another account is INVALID_RESPONSE; an unreadable one too; a missing account is 404', async () => {
    const other = world({ readDirective: ({ kind }) => (kind === 'account' ? { account: 'other' } : undefined) });
    expect(await rejects(other.recovery.getRuns({ request: request() }))).toMatchObject({ code: ERROR_CODES.INVALID_RESPONSE });
    const bad = world({ readDirective: ({ kind }) => (kind === 'account' ? { account: 'unreadable' } : undefined) });
    expect(await rejects(bad.recovery.getRuns({ request: request() }))).toBeInstanceOf(AppError);
    const missing = world({ readDirective: ({ kind }) => (kind === 'account' ? { account: 'missing' } : undefined) });
    expect(await rejects(missing.recovery.getRuns({ request: request() }))).toMatchObject({ status: 404 });
  });

  it('a request that is not a new-run request is refused before any read', async () => {
    const w = world();
    expect(await rejects(w.recovery.getRuns({ request: null }))).toMatchObject({ code: ERROR_CODES.INVALID_REQUEST });
    expect(w.mock.reads).toHaveLength(0);
  });
});

describe('the recovery service sends nothing', () => {
  it('has only the two reads; building it needs a read transport', () => {
    const w = world();
    expect(Object.keys(w.recovery).sort()).toEqual(['getReceipt', 'getRuns']);
    expect(() => createRunCreationRecoveryApi(null)).toThrow(TypeError);
    expect(() => createRunCreationRecoveryApi({ post: () => {} })).toThrow(TypeError);
  });

  it('pins the authentication generation on its reads when it is given one', async () => {
    const get = vi.fn().mockRejectedValue(new AppError('x', { status: 404, code: 'REQUEST_NOT_FOUND' }));
    await rejects(createRunCreationRecoveryApi({ get }).getReceipt({ key: newIdempotencyKey(), request: request(), generation: 7 }));
    expect(get.mock.calls[0][1]).toMatchObject({ generation: 7, query: { operation: 'RESET_RUN' } });
  });
});
