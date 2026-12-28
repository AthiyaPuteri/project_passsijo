import { describe, expect, it, vi } from 'vitest';
import { AppError } from './appError.js';
import { createRefreshCoordinator } from './refreshCoordinator.js';
import { createVerifiedRefresh } from './verifiedRefresh.js';

const START = Date.UTC(2026, 11, 14, 8);
const token = Object.freeze({
  accessToken: 'fresh-token',
  accessTokenExpiresAt: new Date(START + 60_000).toISOString(),
  sessionExpiresAt: new Date(START + 120_000).toISOString(),
});
const profile = { userId: 1 };

function setup() {
  let now = START;
  let state = { generation: 1, status: 'authenticated', user: profile };
  const api = {
    refresh: vi.fn().mockResolvedValue(token),
    me: vi.fn().mockResolvedValue(profile),
  };
  const verifier = createVerifiedRefresh(api, () => state, () => now);
  return {
    api,
    verifier,
    run: () => verifier.run({ generation: state.generation }),
    state: () => state,
    advance: (ms) => { now += ms; },
    nextGeneration: () => { state = { ...state, generation: state.generation + 1 }; },
  };
}

describe('R4 verification slot', () => {
  it('honors Retry-After without sending any requests before the deadline', async () => {
    const { api, run, advance } = setup();
    const failure = new AppError('Busy', { code: 'DATABASE_BUSY', status: 503, retryAfterSeconds: 2 });
    api.me.mockRejectedValueOnce(failure);

    await expect(run()).rejects.toBe(failure);
    advance(1_001);
    await expect(run()).rejects.toMatchObject({ code: 'VERIFICATION_DEFERRED', retryAfterSeconds: 1 });
    expect(api.me).toHaveBeenCalledTimes(1);
    advance(999);
    await expect(run()).resolves.toEqual({ ...token, user: profile });

    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(api.me.mock.calls).toEqual(Array.from({ length: 2 }, () => [
      { headers: { Authorization: 'Bearer fresh-token' }, timeoutMs: 10_000 },
    ]));
    await run();
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });

  it('exhausts after three verification attempts and blocks any additional refresh for that generation', async () => {
    const { api, run, nextGeneration } = setup();
    const failure = new AppError('Timed out', { code: 'REQUEST_TIMEOUT' });
    api.me.mockRejectedValue(failure);
    await expect(run()).rejects.toBe(failure);
    await expect(run()).rejects.toBe(failure);
    await expect(run()).rejects.toMatchObject({ code: 'VERIFICATION_EXHAUSTED', cause: failure });
    await expect(run()).rejects.toMatchObject({ code: 'VERIFICATION_EXHAUSTED' });
    expect(api.me).toHaveBeenCalledTimes(3);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    nextGeneration();
    api.me.mockResolvedValue(profile);
    await expect(run()).resolves.toEqual({ ...token, user: profile });
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });

  it('drops an expired token before the next attempt, even if Retry-After lasts longer', async () => {
    const { api, run, advance } = setup();
    api.me.mockRejectedValueOnce(new AppError('Busy', { status: 503, retryAfterSeconds: 90 }));
    await expect(run()).rejects.toMatchObject({ status: 503 });
    advance(60_000);
    await expect(run()).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });
    await expect(run()).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });
    expect(api.me).toHaveBeenCalledTimes(1);
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });

  it('drops a pending token when a new generation needs refresh', async () => {
    const { api, run, nextGeneration } = setup();
    api.me.mockRejectedValueOnce(new AppError('Network error', { code: 'NETWORK_ERROR' }));
    await expect(run()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    nextGeneration();
    api.refresh.mockResolvedValueOnce({ ...token, accessToken: 'token-of-new-generation' });
    await expect(run()).resolves.toMatchObject({ accessToken: 'token-of-new-generation' });
    expect(api.me).toHaveBeenLastCalledWith({ headers: { Authorization: 'Bearer token-of-new-generation' }, timeoutMs: 10_000 });
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });

  it('discards a pending token after /me confirms a different identity on retry', async () => {
    const { api, run } = setup();
    api.me.mockRejectedValueOnce(new AppError('Timed out', { code: 'REQUEST_TIMEOUT' }));
    api.me.mockResolvedValueOnce({ userId: 2 });
    await expect(run()).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' });
    await expect(run()).rejects.toMatchObject({ code: 'REFRESH_USER_MISMATCH' });
    await expect(run()).rejects.toMatchObject({ code: 'REFRESH_USER_MISMATCH' });
    expect(api.me).toHaveBeenCalledTimes(2);
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });

  it('a 403 of a web filter on the verification is an outage (tried again with the same token); a 403 of the BIONS server is not', async () => {
    const { api, run } = setup();
    const filtered = new AppError('Blocked', { code: 'NON_JSON_ERROR_RESPONSE', status: 403 });
    api.me.mockRejectedValueOnce(filtered);
    await expect(run()).rejects.toBe(filtered);
    await expect(run()).resolves.toEqual({ ...token, user: profile });
    expect(api.refresh).toHaveBeenCalledTimes(1);

    api.me.mockRejectedValueOnce(new AppError('No', { code: 'FORBIDDEN', status: 403 }));
    await expect(run()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(run()).rejects.toMatchObject({ code: 'FORBIDDEN' }); // held: not asked again
    expect(api.me).toHaveBeenCalledTimes(3);
  });

  it.each(['TOKEN_INVALID', 'TOKEN_EXPIRED', 'SESSION_ENDED', 'INVALID_RESPONSE', 'REQUEST_ABORTED'])(
    'drops the token after a terminal verification error %s',
    async (code) => {
      const { api, run } = setup();
      const error = new AppError('Verification failed', { code });
      api.me.mockRejectedValueOnce(error);
      await expect(run()).rejects.toBe(error);
      await expect(run()).rejects.toMatchObject({ code });
      expect(api.me).toHaveBeenCalledTimes(1);
      expect(api.refresh).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['REFRESH_TOKEN_INVALID', false],
    ['SERVICE_UNAVAILABLE', false],
    ['NETWORK_ERROR', true],
    ['REQUEST_TIMEOUT', true],
    ['OUTCOME_UNCONFIRMED', true],
    ['INVALID_RESPONSE', true],
  ])('propagates POST failure %s without attempting verification', async (code, outcomeUncertain) => {
    const { api, run } = setup();
    const error = new AppError('Refresh failed', { code, outcomeUncertain });
    api.refresh.mockRejectedValueOnce(error);
    await expect(run()).rejects.toBe(error);
    if (outcomeUncertain) await expect(run()).rejects.toMatchObject({ code, outcomeUncertain: true });
    expect(api.me).not.toHaveBeenCalled();
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('generation boundaries', () => {
  it('skips POST when the supplied generation is already stale', async () => {
    const { verifier, api, nextGeneration } = setup();
    nextGeneration();
    await expect(verifier.run({ generation: 1 })).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(api.refresh).not.toHaveBeenCalled();
    expect(api.me).not.toHaveBeenCalled();
  });

  it('discards a refresh result when generation changes while POST is on the wire', async () => {
    const { api, run, nextGeneration } = setup();
    let finishRefresh;
    api.refresh.mockReturnValueOnce(new Promise((resolve) => { finishRefresh = resolve; }));
    const flight = run();
    nextGeneration();
    finishRefresh(token);
    await expect(flight).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(api.me).not.toHaveBeenCalled();
  });

  it('skips verification if the generation changes between POST completion and GET', async () => {
    const { api, run, nextGeneration } = setup();
    const flight = run();
    await Promise.resolve();
    nextGeneration();
    await expect(flight).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(api.me).not.toHaveBeenCalled();
  });

  it('discards a response when generation changes while GET /me is pending', async () => {
    const { api, run, nextGeneration } = setup();
    let finishVerification;
    api.me.mockReturnValueOnce(new Promise((resolve) => { finishVerification = resolve; }));
    const flight = run();
    await vi.waitFor(() => expect(api.me).toHaveBeenCalledOnce());
    nextGeneration();
    finishVerification(profile);
    await expect(flight).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
  });

  it('rechecks generation between the verified result and the store write', async () => {
    const { verifier, state, nextGeneration } = setup();
    const accept = vi.fn();
    const coordinator = createRefreshCoordinator({
      refresh: async (context) => {
        const answer = await verifier.run(context);
        nextGeneration();
        return answer;
      },
      getAuth: state,
      accept,
      runExclusive: (task) => task(),
    });
    await expect(coordinator.refreshSession()).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(accept).not.toHaveBeenCalled();
  });
});
