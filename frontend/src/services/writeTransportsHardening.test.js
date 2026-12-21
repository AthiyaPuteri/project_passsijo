// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { buildPlaceOrderRequest } from '../utils/placeOrderContract.js';
import { ERROR_CODES } from './appError.js';
import { getCommunityWriteApi } from './communityTransport.js';
import { getOrderSubmissionApi } from './orderTransport.js';

/** Batch 17b-PM (PM-02): the REAL order and community write transports (the app transport, the guards, the services), against the mock API. Nothing here reaches a backend. */
setupMockServer();

const KEY = '3f0f6d0e-6a55-4b8e-9a55-0c2f6f3f7a11';
let seen;
const observe = ({ request }) => { seen.push(`${request.method} ${new URL(request.url).pathname.replace('/api/v1', '')}`); };
beforeEach(() => {
  seen = [];
  resetAuthStoreForTests();
  useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-write' }));
  vi.stubEnv('VITE_API_MODE', 'mock');
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  vi.unstubAllEnvs();
});
const generation = () => useAuthStore.getState().generation;
const fail = (promise) => promise.then(() => null, (error) => error);
const order = () => buildPlaceOrderRequest({ accountId: 1, paperRunId: 2, instrumentId: 1, side: 'BUY', price: '5500.00', shares: '500' }).request;

describe('the order write', () => {
  it('without a generation nothing is sent (when switched on)', async () => {
    vi.stubEnv('VITE_ENABLE_ORDER_SUBMISSION', 'true');
    const error = await fail(getOrderSubmissionApi().placeOrder({ request: order(), idempotencyKey: KEY }));
    expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(seen.filter((entry) => entry.startsWith('POST'))).toEqual([]);
  });

  it('with a generation and a key it makes exactly one POST /orders (mock), with the key, and never a second', async () => {
    vi.stubEnv('VITE_ENABLE_ORDER_SUBMISSION', 'true');
    let keys = [];
    server.use(http.post('*/api/v1/orders', ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      return HttpResponse.json({}, { status: 503, headers: { 'Content-Type': 'application/json' } });
    }));
    const error = await fail(getOrderSubmissionApi().placeOrder({ request: order(), idempotencyKey: KEY, generation: generation() }));
    expect(error).not.toBeNull();
    expect(keys).toEqual([KEY]);
    expect(seen.filter((entry) => entry === 'POST /orders')).toHaveLength(1);
  });

  it('is switched off by default: ORDER_SUBMISSION_DISABLED and no request at all', async () => {
    const error = await fail(getOrderSubmissionApi().placeOrder({ request: order(), idempotencyKey: KEY, generation: generation() }));
    expect(error.code).toBe('ORDER_SUBMISSION_DISABLED');
    expect(seen).toEqual([]);
  });
});

describe('the community writes', () => {
  it('a verified change with a generation goes through (mock)', async () => {
    const answer = await fail(getCommunityWriteApi().setFollow({ handle: 'nadia_p', on: true, generation: generation() }));
    expect(seen).toContain('PUT /profiles/nadia_p/follow');
    void answer; // the mock may answer or refuse: what matters here is that the request was allowed to leave
  });

  it('a change without a generation is refused before it leaves', async () => {
    expect((await fail(getCommunityWriteApi().setFollow({ handle: 'nadia_p', on: true }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(getCommunityWriteApi().createPost({ post: { body: 'x' } }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(getCommunityWriteApi().setReaction({ postId: 1, type: null }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(seen).toEqual([]);
  });

  it('a handle or a post id that is not one never reaches the network', async () => {
    const g = generation();
    expect((await fail(getCommunityWriteApi().setFollow({ handle: '../orders', on: true, generation: g }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(getCommunityWriteApi().setBlock({ handle: 'a b', on: false, generation: g }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(getCommunityWriteApi().createReply({ postId: '1/../orders', reply: {}, generation: g }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(getCommunityWriteApi().setReaction({ postId: -3, type: 'LIKE', generation: g }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(seen).toEqual([]);
  });

  it('after the session changed the call is refused by the transport and nothing leaves (the generation is the old one)', async () => {
    const old = generation();
    useAuthStore.getState().clearSession();
    useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-two' }));
    const error = await fail(getCommunityWriteApi().setFollow({ handle: 'nadia_p', on: true, generation: old }));
    expect(error).not.toBeNull();
    expect(seen).toEqual([]);
  });
});
