import { AppError, ERROR_CODES, UNINTERPRETABLE_CODES } from './appError.js';
import { refreshHoldKind } from './sessionPolicy.js';

const MAX_ATTEMPTS = 3;
const VERIFICATION_TIMEOUT_MS = 10_000;
const HOLD_MESSAGES = Object.freeze({
  uncertain: 'The refresh outcome remains uncertain.',
  service: 'Automatic refresh is paused after a service failure.',
  verification: 'Automatic refresh is paused after identity verification failed.',
});

function failure(code, options) {
  return new AppError('The refreshed identity could not be verified.', { ...options, code });
}

function isTemporary(error) {
  return error.code === ERROR_CODES.NETWORK_ERROR || error.code === ERROR_CODES.REQUEST_TIMEOUT ||
    error.status === 429 || (error.status >= 500 && error.status <= 599) ||
    // A 403 that is not the BIONS server's own (a web filter in front of it): an outage, not a refusal.
    (error.status === 403 && UNINTERPRETABLE_CODES.includes(error.code));
}

// Each run, including an R4 retry, executes under the coordinator's single-flight and Web Lock.
export function createVerifiedRefresh(api, getState, now = Date.now, { bootstrap = false } = {}) {
  let pending = null;
  // A verifier owns its own pending token and hold, scoped to one generation.
  let hold = null;

  function clear() {
    pending = null;
    hold = null;
  }

  function holdRefresh(generation, kind, error) {
    pending = null;
    const { code, status, outcomeUncertain, requestId, retryAfterSeconds } = error;
    hold = { generation, kind, code, status, outcomeUncertain, requestId, retryAfterSeconds };
  }

  function checkGeneration(generation) {
    const state = getState();
    const allowed = bootstrap
      ? state.status === 'checking' || state.status === 'temporarilyUnavailable'
      : state.status === 'authenticated';
    if (state.generation !== generation || !allowed) throw failure(ERROR_CODES.REQUEST_ABORTED);
    return state.user?.userId;
  }

  function checkExpiry(candidate) {
    const time = now();
    let code;
    if (time >= Date.parse(candidate.sessionExpiresAt)) code = 'SESSION_EXPIRED';
    else if (time >= Date.parse(candidate.accessTokenExpiresAt)) code = 'TOKEN_EXPIRED';
    if (!code) return;

    const error = failure(code);
    holdRefresh(candidate.generation, 'verification', error);
    throw error;
  }

  function recordRefreshFailure(error, generation) {
    checkGeneration(generation);
    const kind = refreshHoldKind(error);
    if (kind !== null) holdRefresh(generation, kind, error);
  }

  async function startVerification(generation) {
    let answer;
    try {
      answer = await api.refresh();
    } catch (error) {
      recordRefreshFailure(error, generation);
      throw error;
    }
    checkGeneration(generation);
    const { accessToken, accessTokenExpiresAt, sessionExpiresAt } = answer;
    return { generation, accessToken, accessTokenExpiresAt, sessionExpiresAt, attempts: 0, notBefore: 0 };
  }

  async function run({ generation, verificationOnly = false }) {
    const userId = checkGeneration(generation);
    if (hold?.generation === generation) {
      throw new AppError(HOLD_MESSAGES[hold.kind], hold);
    }
    const waiting = pending?.generation === generation ? pending : null;
    if (verificationOnly && waiting === null) throw failure('VERIFICATION_UNAVAILABLE');
    const candidate = waiting ?? await startVerification(generation);
    checkGeneration(generation);

    checkExpiry(candidate);
    const remaining = candidate.notBefore - now();
    if (remaining > 0) throw failure('VERIFICATION_DEFERRED', { retryAfterSeconds: Math.ceil(remaining / 1000) });

    const { accessToken, accessTokenExpiresAt, sessionExpiresAt } = candidate;
    candidate.attempts += 1;
    try {
      const user = await api.me({ headers: { Authorization: `Bearer ${accessToken}` }, timeoutMs: VERIFICATION_TIMEOUT_MS });
      checkGeneration(generation);
      checkExpiry(candidate);
      if (!bootstrap && user.userId !== userId) throw failure('REFRESH_USER_MISMATCH');
      pending = null;
      return { user, accessToken, accessTokenExpiresAt, sessionExpiresAt };
    } catch (error) {
      checkGeneration(generation);
      if (!isTemporary(error)) {
        holdRefresh(generation, 'verification', error);
        throw error;
      }
      if (candidate.attempts >= MAX_ATTEMPTS) {
        const exhausted = failure('VERIFICATION_EXHAUSTED', { status: error.status, requestId: error.requestId, cause: error });
        holdRefresh(generation, 'verification', exhausted);
        throw exhausted;
      }
      // Do not retain a token that expired while GET /me was in flight.
      checkExpiry(candidate);
      candidate.notBefore = now() + (error.retryAfterSeconds ?? 0) * 1000;
      pending = candidate;
      throw error;
    }
  }

  return { run, clear, recordRefreshFailure };
}
