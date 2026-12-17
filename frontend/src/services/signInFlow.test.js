import { describe, expect, it, vi } from 'vitest';
import { canOpenWebApp } from '../utils/authContract.js';
import { AppError, ERROR_CODES } from './appError.js';
import { createSignInFlow } from './signInFlow.js';

const CHALLENGE_ID = 'c'.repeat(43);
const challenge = { challengeId: CHALLENGE_ID, purpose: 'NEW_DEVICE_SIGN_IN', method: 'EMAIL', sentTo: 'r***@x.test', expiresAt: '2099-01-01T00:00:00Z', attemptsLeft: 5 };
const user = { userId: 1, username: 'raka', role: 'CUSTOMER', status: 'ACTIVE', email: null, emailVerified: true, staffRoles: null };
const profile = { ...user, staffRoles: [] };
const tokens = { accessToken: 'new-token', accessTokenExpiresAt: '2099-01-01T00:00:00Z', sessionExpiresAt: '2099-01-02T00:00:00Z' };
const signedIn = { kind: 'signedIn', session: { ...tokens, user } };
const error = (code, status = 401, values) => new AppError('server text', { code, status, details: { fieldErrors: [], values: values ?? {} } });
const deferred = () => Promise.withResolvers();

/** A tiny stand-in for the store: status, generation, challenge. The commits behave like the real guarded actions. */
function setup(overrides = {}) {
  const ctx = { status: 'anonymous', generation: 3, challengeId: null };
  const log = { commitSession: [], commitChallenge: [], attempts: [], cancels: 0, locks: 0, markers: 0, order: [] };
  const lockState = { inside: false };
  const api = {
    login: vi.fn(async () => { log.order.push('login'); expect(lockState.inside).toBe(true); return signedIn; }),
    verifyCode: vi.fn(async () => { log.order.push('verify'); expect(lockState.inside).toBe(true); return { ...tokens, user }; }),
    me: vi.fn(async () => { log.order.push('me'); expect(lockState.inside).toBe(true); return profile; }),
  };
  const flow = createSignInFlow({
    runExclusive: async (task) => {
      log.locks += 1;
      lockState.inside = true;
      try { return await task(); } finally { lockState.inside = false; }
    },
    api,
    readContext: () => ({ ...ctx }),
    waitUntilChecked: vi.fn(async () => {}),
    commitSession: vi.fn((session, generation) => {
      log.order.push('commit');
      if (generation !== ctx.generation || ctx.status === 'authenticated') return false;
      log.commitSession.push(session);
      ctx.status = 'authenticated';
      ctx.generation += 1;
      ctx.challengeId = null;
      return true;
    }),
    commitChallenge: vi.fn((value, generation) => {
      if (generation !== ctx.generation || ctx.status === 'authenticated') return false;
      log.commitChallenge.push(value);
      ctx.status = 'verificationRequired';
      ctx.generation += 1;
      ctx.challengeId = value.challengeId;
      return true;
    }),
    recordAttemptsLeft: vi.fn((left, generation) => { if (generation === ctx.generation) log.attempts.push(left); return generation === ctx.generation; }),
    cancelChallenge: vi.fn(() => {
      log.cancels += 1;
      if (ctx.status !== 'verificationRequired') return false;
      ctx.status = 'anonymous';
      ctx.generation += 1;
      ctx.challengeId = null;
      return true;
    }),
    removeMarker: vi.fn(() => { log.markers += 1; return { status: 'removed' }; }),
    canOpenApp: (value) => canOpenWebApp(value),
    ...overrides,
  });
  return { flow, api, ctx, log };
}

const credentials = { username: 'raka', password: 'rahasia' };

describe('login answered 200', () => {
  it('checks the identity with the NEW token inside the same lock and installs the verified profile', async () => {
    const { flow, api, log } = setup();
    await expect(flow.signIn(credentials)).resolves.toEqual({ kind: 'signedIn' });
    expect(log.order).toEqual(['login', 'me', 'commit']);
    expect(log.locks).toBe(1);
    expect(api.me).toHaveBeenCalledWith(expect.objectContaining({ headers: { Authorization: 'Bearer new-token' }, timeoutMs: 10_000 }));
    expect(log.commitSession[0]).toMatchObject({ accessToken: 'new-token', user: profile });
    expect(log.markers).toBe(1);
  });

  it('reports a sign-out marker that could not be removed, without failing the sign-in', async () => {
    const { flow } = setup({ removeMarker: () => ({ status: 'failed' }) });
    await expect(flow.signIn(credentials)).resolves.toEqual({ kind: 'signedIn', markerCleanup: { status: 'failed' } });
  });

  it('installs nothing when the identity check fails (temporary or not), and makes no second call', async () => {
    for (const failure of [error('X', 503), new AppError('x', { code: ERROR_CODES.NETWORK_ERROR }), new AppError('x', { code: ERROR_CODES.REQUEST_TIMEOUT }), error('TOKEN_INVALID', 401)]) {
      const { flow, api, log } = setup();
      api.me.mockRejectedValue(failure);
      await expect(flow.signIn(credentials)).rejects.toBe(failure);
      expect(log.commitSession).toEqual([]);
      expect(api.login).toHaveBeenCalledTimes(1);
      expect(api.me).toHaveBeenCalledTimes(1);
      expect(log.markers).toBe(0);
    }
  });

  it('refuses a profile of another user', async () => {
    const { flow, api, log } = setup();
    api.me.mockResolvedValue({ ...profile, userId: 2 });
    await expect(flow.signIn(credentials)).rejects.toMatchObject({ code: 'IDENTITY_MISMATCH' });
    expect(log.commitSession).toEqual([]);
  });

  it.each([
    ['SYSTEM', { ...profile, role: 'SYSTEM' }],
    ['suspended', { ...profile, status: 'SUSPENDED' }],
    ['staff without roles', { ...profile, role: 'STAFF', staffRoles: [] }],
    ['staff with an ended role', { ...profile, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: '2020-01-01T00:00:00Z' }] }],
  ])('refuses a %s profile: no area in the web app', async (_name, bad) => {
    const { flow, api, log } = setup();
    api.login.mockResolvedValue({ kind: 'signedIn', session: { ...tokens, user: { ...user, role: bad.role } } });
    api.me.mockResolvedValue(bad);
    await expect(flow.signIn(credentials)).rejects.toMatchObject({ code: 'ACCOUNT_NOT_ALLOWED', status: 403 });
    expect(log.commitSession).toEqual([]);
  });

  it('accepts an active staff member with an active role', async () => {
    const staff = { ...profile, role: 'STAFF', staffRoles: [{ code: 'SUPPORT', expiresAt: null }] };
    const { flow, api, log } = setup();
    api.login.mockResolvedValue({ kind: 'signedIn', session: { ...tokens, user: { ...user, role: 'STAFF' } } });
    api.me.mockResolvedValue(staff);
    await flow.signIn(credentials);
    expect(log.commitSession[0].user).toMatchObject({ role: 'STAFF' });
  });

  it('a failed login installs nothing', async () => {
    const { flow, api, log } = setup();
    api.login.mockRejectedValue(error('INVALID_CREDENTIALS'));
    await expect(flow.signIn(credentials)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(api.me).not.toHaveBeenCalled();
    expect(log.commitSession).toEqual([]);
    expect(log.commitChallenge).toEqual([]);
  });
});

describe('login answered 202', () => {
  it('keeps the challenge through the guarded store action and installs no session and no identity call', async () => {
    const { flow, api, ctx, log } = setup();
    api.login.mockResolvedValue({ kind: 'verificationRequired', challenge });
    await expect(flow.signIn(credentials)).resolves.toEqual({ kind: 'verificationRequired' });
    expect(log.commitChallenge).toEqual([challenge]);
    expect(ctx.status).toBe('verificationRequired');
    expect(api.me).not.toHaveBeenCalled();
    expect(log.commitSession).toEqual([]);
    expect(log.markers).toBe(0);
  });

  it('does not resolve with the challenge itself (the store is the only place that holds it)', async () => {
    const { flow, api } = setup();
    api.login.mockResolvedValue({ kind: 'verificationRequired', challenge });
    expect(JSON.stringify(await flow.signIn(credentials))).not.toContain(CHALLENGE_ID);
  });
});

describe('generation safety of login', () => {
  it('a late answer for a context that changed is refused (another session was installed meanwhile)', async () => {
    const { flow, api, ctx, log } = setup();
    const gate = deferred();
    api.login.mockImplementation(async () => { await gate.promise; return signedIn; });
    const pending = flow.signIn(credentials);
    await vi.waitFor(() => expect(api.login).toHaveBeenCalled());
    ctx.status = 'authenticated'; // user B signed in (for example in this tab through the bootstrap)
    ctx.generation += 1;
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(api.me).not.toHaveBeenCalled();
    expect(log.commitSession).toEqual([]);
  });

  it('a context that changes while GET /me is running is refused, with no commit and no marker change', async () => {
    const { flow, api, ctx, log } = setup();
    const gate = deferred();
    api.me.mockImplementation(async () => { await gate.promise; return profile; });
    const pending = flow.signIn(credentials);
    await vi.waitFor(() => expect(api.me).toHaveBeenCalled());
    ctx.generation += 1;
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(log.commitSession).toEqual([]);
    expect(log.markers).toBe(0);
  });

  it('a late 202 is refused when the context changed', async () => {
    const { flow, api, ctx, log } = setup();
    const gate = deferred();
    api.login.mockImplementation(async () => { await gate.promise; return { kind: 'verificationRequired', challenge }; });
    const pending = flow.signIn(credentials);
    await vi.waitFor(() => expect(api.login).toHaveBeenCalled());
    ctx.generation += 1;
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(log.commitChallenge).toEqual([]);
  });

  it('an aborted request installs nothing even when the answer arrives', async () => {
    const { flow, api, log } = setup();
    const controller = new AbortController();
    const gate = deferred();
    api.login.mockImplementation(async () => { await gate.promise; return signedIn; });
    const pending = flow.signIn({ ...credentials, signal: controller.signal });
    await vi.waitFor(() => expect(api.login).toHaveBeenCalled());
    controller.abort();
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(log.commitSession).toEqual([]);
  });

  it('does not start while a session is open', async () => {
    const { flow, api, ctx } = setup();
    ctx.status = 'authenticated';
    await expect(flow.signIn(credentials)).rejects.toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(api.login).not.toHaveBeenCalled();
  });

  it('waits for the startup session check and uses the generation AFTER it', async () => {
    const check = deferred();
    const { flow, api, ctx, log } = setup({ waitUntilChecked: () => check.promise });
    ctx.status = 'checking';
    const pending = flow.signIn(credentials);
    await Promise.resolve();
    expect(api.login).not.toHaveBeenCalled();
    ctx.status = 'anonymous';
    ctx.generation += 1; // the check ended and changed the context
    check.resolve();
    await pending;
    expect(log.commitSession).toHaveLength(1);
  });

  it('after the startup check restored a session, the sign-in is refused without any request', async () => {
    const check = deferred();
    const { flow, api, ctx } = setup({ waitUntilChecked: () => check.promise });
    ctx.status = 'checking';
    const pending = flow.signIn(credentials);
    ctx.status = 'authenticated';
    check.resolve();
    await expect(pending).rejects.toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(api.login).not.toHaveBeenCalled();
  });

  it('can sign in from temporarilyUnavailable (the check could not finish)', async () => {
    const { flow, ctx, log } = setup();
    ctx.status = 'temporarilyUnavailable';
    await flow.signIn(credentials);
    expect(log.commitSession).toHaveLength(1);
  });
});

describe('verification', () => {
  const waiting = () => {
    const parts = setup();
    parts.ctx.status = 'verificationRequired';
    parts.ctx.challengeId = CHALLENGE_ID;
    return parts;
  };
  const input = { challengeId: CHALLENGE_ID, code: '123456' };

  it('sends the challenge id and code, then checks the identity with the new token and installs the session', async () => {
    const { flow, api, ctx, log } = waiting();
    await expect(flow.verifyDevice(input)).resolves.toEqual({ kind: 'signedIn' });
    expect(api.verifyCode).toHaveBeenCalledWith(expect.objectContaining(input));
    expect(log.order).toEqual(['verify', 'me', 'commit']);
    expect(log.locks).toBe(1);
    expect(ctx.challengeId).toBeNull();
    expect(ctx.status).toBe('authenticated');
  });

  it('never sends a code for another challenge, or without one', async () => {
    const { flow, api } = waiting();
    await expect(flow.verifyDevice({ ...input, challengeId: 'd'.repeat(43) })).rejects.toMatchObject({ code: 'CODE_CHALLENGE_INVALID' });
    const idle = setup();
    await expect(idle.flow.verifyDevice(input)).rejects.toMatchObject({ code: 'CODE_CHALLENGE_INVALID' });
    expect(api.verifyCode).not.toHaveBeenCalled();
    expect(idle.api.verifyCode).not.toHaveBeenCalled();
  });

  it('a wrong code records the attempts left the server reported (guarded) and rethrows', async () => {
    const { flow, api, log } = waiting();
    const failure = error('CODE_INVALID', 401, { attemptsLeft: 3 });
    api.verifyCode.mockRejectedValue(failure);
    await expect(flow.verifyDevice(input)).rejects.toBe(failure);
    expect(log.attempts).toEqual([3]);
    expect(log.commitSession).toEqual([]);
  });

  it.each(['TOO_MANY_ATTEMPTS', 'CODE_EXPIRED', 'CODE_CHALLENGE_ENDED', 'CODE_CHALLENGE_INVALID', 'CODE_NOT_SENT'])('%s installs nothing', async (code) => {
    const { flow, api, log } = waiting();
    api.verifyCode.mockRejectedValue(error(code, 401));
    await expect(flow.verifyDevice(input)).rejects.toMatchObject({ code });
    expect(log.commitSession).toEqual([]);
    expect(api.me).not.toHaveBeenCalled();
  });

  it('after the code was accepted but the identity check fails, the used-up challenge is forgotten', async () => {
    const { flow, api, ctx, log } = waiting();
    api.me.mockRejectedValue(error('X', 503));
    await expect(flow.verifyDevice(input)).rejects.toMatchObject({ status: 503 });
    expect(log.cancels).toBe(1);
    expect(ctx.status).toBe('anonymous');
    expect(log.commitSession).toEqual([]);
  });

  it('a late answer after "change account" is refused: no identity call, no session', async () => {
    const { flow, api, ctx, log } = waiting();
    const gate = deferred();
    api.verifyCode.mockImplementation(async () => { await gate.promise; return { ...tokens, user }; });
    const pending = flow.verifyDevice(input);
    flow.cancelVerification();
    expect(ctx.status).toBe('anonymous');
    gate.resolve();
    await expect(pending).rejects.toMatchObject({ code: ERROR_CODES.REQUEST_ABORTED });
    expect(api.me).not.toHaveBeenCalled();
    expect(log.commitSession).toEqual([]);
    expect(log.cancels).toBe(1); // only the explicit cancel; a stale failure does not cancel a newer context
  });

  it('a stale identity failure does not cancel a newer challenge', async () => {
    const { flow, api, ctx, log } = waiting();
    const gate = deferred();
    api.me.mockImplementation(async () => { await gate.promise; throw error('X', 503); });
    const pending = flow.verifyDevice(input);
    await vi.waitFor(() => expect(api.me).toHaveBeenCalled());
    ctx.generation += 1;
    gate.resolve();
    await expect(pending).rejects.toBeDefined();
    expect(log.cancels).toBe(0);
  });

  it('cancelVerification calls no backend', () => {
    const { flow, api } = waiting();
    flow.cancelVerification();
    expect(api.login).not.toHaveBeenCalled();
    expect(api.verifyCode).not.toHaveBeenCalled();
    expect(api.me).not.toHaveBeenCalled();
  });
});
