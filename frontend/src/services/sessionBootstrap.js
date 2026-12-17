import { AppError, ERROR_CODES } from './appError.js';

const blockingMarkers = new Set(['valid', 'stale', 'malformed']);

function classifyMarker({ status, reason }) {
  if (status === 'absent') return { kind: 'recoveryPermitted' };
  if (blockingMarkers.has(status)) return { kind: 'markerBlocked', markerStatus: status };
  return { kind: 'storageUnavailable', reason: reason ?? 'STORAGE_ERROR' };
}

function classifyLockFailure(error) {
  const code = error instanceof AppError ? error.code : ERROR_CODES.UNKNOWN_ERROR;
  return {
    kind: 'lockUnavailable',
    code,
    reason: error?.cause?.name === 'SecurityError' ? 'SECURITY_ERROR' : null,
  };
}

const definitiveRejections = new Set([
  'REFRESH_TOKEN_INVALID', 'REFRESH_TOKEN_REUSED', 'SESSION_EXPIRED', 'SESSION_ENDED',
  'TOKEN_INVALID', 'TOKEN_EXPIRED', 'AUTH_REQUIRED',
]);

function classifyRecoveryFailure(error) {
  if (!(error instanceof AppError)) return { kind: 'sessionUnavailable', code: ERROR_CODES.UNKNOWN_ERROR };

  const { code, status, outcomeUncertain, retryAfterSeconds } = error;
  const definitive = !outcomeUncertain && (
    (status === 401 && definitiveRejections.has(code)) || (status === null && code === 'SESSION_EXPIRED')
  );
  return { kind: definitive ? 'noSession' : 'sessionUnavailable', code, outcomeUncertain, retryAfterSeconds };
}

/** Restore only the original bootstrap context, inside the same lock as the marker read. */
export function createSessionBootstrap({ getContext, runExclusive, readMarker, verifier, acceptSession, completeBootstrap }) {
  let flight = null;

  async function check(generation, status, verificationOnly) {
    const stillCurrent = () => {
      const current = getContext();
      return current.status === status && current.generation === generation;
    };
    const changed = { kind: 'generationChanged' };
    if (!stillCurrent()) return changed;

    function finish(outcome, finalStatus) {
      return stillCurrent() && completeBootstrap(finalStatus, generation) ? outcome : changed;
    }

    try {
      return await runExclusive(async () => {
        if (!stillCurrent()) return changed;
        const gate = classifyMarker(readMarker());
        if (!stillCurrent()) return changed;
        if (gate.kind !== 'recoveryPermitted') {
          verifier.clear();
          return finish(gate, gate.kind === 'markerBlocked' ? 'anonymous' : 'temporarilyUnavailable');
        }

        let session;
        try {
          session = await verifier.run({ generation, verificationOnly });
        } catch (error) {
          const outcome = classifyRecoveryFailure(error);
          return finish(outcome, outcome.kind === 'noSession' ? 'anonymous' : 'temporarilyUnavailable');
        }

        if (!stillCurrent()) return changed;
        if (!acceptSession(session, generation)) {
          return finish({ kind: 'sessionUnavailable', code: ERROR_CODES.INVALID_RESPONSE }, 'temporarilyUnavailable');
        }
        return { kind: 'restored' };
      }, { operation: 'bootstrap' });
    } catch (error) {
      return finish(classifyLockFailure(error), 'temporarilyUnavailable');
    }
  }

  function start(verificationOnly) {
    const { status, generation } = getContext();
    if (flight?.generation === generation) return flight.promise;
    if (status !== (verificationOnly ? 'temporarilyUnavailable' : 'checking')) {
      return Promise.resolve({ kind: 'skipped', status });
    }

    const previous = flight?.promise ?? Promise.resolve();
    const promise = previous.then(() => check(generation, status, verificationOnly)).finally(() => {
      if (flight?.promise === promise) flight = null;
    });
    flight = { generation, promise };
    return promise;
  }

  return {
    bootstrapSession: () => start(false),
    retryBootstrapVerification: () => start(true),
  };
}
