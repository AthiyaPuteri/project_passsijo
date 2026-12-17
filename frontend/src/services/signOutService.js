import { AppError, ERROR_CODES } from './appError.js';

function describeFailure(error) {
  if (!(error instanceof AppError)) return { code: ERROR_CODES.UNKNOWN_ERROR, outcomeUncertain: false };
  const { code, status, outcomeUncertain, retryAfterSeconds } = error;
  return { code, status, outcomeUncertain, retryAfterSeconds };
}

function beforeDispatch(error, details) {
  return {
    serverConfirmed: 'unknown', localCleared: false, logoutStarted: false,
    error: describeFailure(error), ...details,
  };
}

function aborted(signal) {
  const code = signal?.reason?.name === 'TimeoutError' ? ERROR_CODES.REQUEST_TIMEOUT : ERROR_CODES.REQUEST_ABORTED;
  return new AppError('Sign-out was stopped before dispatch.', { code });
}

function notDispatched(error) {
  // These are the existing HTTP client's preflight and pre-abort diagnostics.
  return error instanceof AppError && error.status === null && !error.outcomeUncertain &&
    [ERROR_CODES.INVALID_REQUEST, ERROR_CODES.REQUEST_ABORTED, ERROR_CODES.REQUEST_TIMEOUT].includes(error.code);
}

/** Explicit sign-out. All state-changing work belongs to the caller's original generation. */
export function createSignOutService({ runExclusive, api, marker, getContext, endSession, recordRefreshFailure }) {
  const flights = new Map();

  async function execute({ generation, userId }, signal) {
    const checkContext = () => {
      const current = getContext();
      if (current.generation !== generation || current.status !== 'authenticated' || current.userId !== userId) throw aborted();
    };
    const checkActive = () => {
      checkContext();
      if (signal?.aborted) throw aborted(signal);
    };

    checkActive();
    const previous = marker.read();
    if (previous.status !== 'absent') {
      const code = previous.status === 'unavailable' ? 'SIGN_OUT_MARKER_READ_FAILED' : 'SIGN_OUT_MARKER_BLOCKED';
      return beforeDispatch(new AppError('A sign-out marker prevents dispatch.', { code }), {
        markerStatus: previous.status, storageReason: previous.reason,
      });
    }

    let tokens;
    try {
      tokens = await api.refresh({ signal });
    } catch (error) {
      checkContext();
      recordRefreshFailure(error, generation);
      throw error;
    }
    checkActive();

    const headers = { Authorization: 'Bearer ' + tokens.accessToken };
    const user = await api.me({ headers, signal, timeoutMs: 10_000 });
    checkActive();
    if (user.userId !== userId) {
      const error = new AppError('The cookie verified a different user.', { code: 'REFRESH_USER_MISMATCH' });
      return beforeDispatch(error, { localCleared: endSession(error.code, generation) });
    }

    const written = marker.write();
    if (written.status !== 'written') {
      return beforeDispatch(new AppError('Sign-out marker write failed.', { code: 'SIGN_OUT_MARKER_WRITE_FAILED' }), {
        markerStatus: written.status, storageReason: written.reason,
      });
    }

    try {
      checkActive();
    } catch (error) {
      return beforeDispatch(error, { markerCleanup: marker.remove() });
    }

    try {
      await api.logout({ headers, signal });
    } catch (error) {
      if (notDispatched(error)) return beforeDispatch(error, { markerCleanup: marker.remove() });

      const alreadyEnded = error instanceof AppError && !error.outcomeUncertain && error.status === 401 && error.code === 'SESSION_ENDED';
      const localCleared = endSession(alreadyEnded ? 'SESSION_ENDED' : 'SIGN_OUT_UNCONFIRMED', generation);
      return {
        serverConfirmed: alreadyEnded ? 'alreadyEnded' : 'unknown',
        localCleared, logoutStarted: true, markerCleanup: { status: 'retained' },
        error: describeFailure(error),
        ...(!alreadyEnded && { warning: 'Server belum mengonfirmasi bahwa sesi telah berakhir.' }),
      };
    }

    const localCleared = endSession('SIGNED_OUT', generation);
    return { serverConfirmed: true, localCleared, logoutStarted: true, markerCleanup: marker.remove() };
  }

  return function signOut({ signal } = {}) {
    const context = getContext();
    if (context.status !== 'authenticated' || context.userId == null) {
      return Promise.resolve(beforeDispatch(new AppError('There is no active session to sign out.', { code: 'AUTH_REQUIRED' })));
    }

    const { generation } = context;
    if (flights.has(generation)) return flights.get(generation);
    const flight = runExclusive(() => execute(context, signal), { operation: 'logout', signal })
      .catch((error) => beforeDispatch(error))
      .finally(() => flights.delete(generation));
    flights.set(generation, flight);
    return flight;
  };
}
