import { AppError, ERROR_CODES } from './appError.js';

const endedSessionCodes = new Set(['SESSION_EXPIRED', 'SESSION_ENDED']);
const rejectedTokenCodes = new Set(['TOKEN_INVALID', 'AUTH_REQUIRED']);
const rejectedRefreshCodes = new Set(['REFRESH_TOKEN_INVALID', 'REFRESH_TOKEN_REUSED', 'REFRESH_USER_MISMATCH']);

export function sessionEndReason(error, context) {
  if (!(error instanceof AppError) || error.outcomeUncertain || !Number.isInteger(context.generation)) return null;

  const { code, status } = error;
  if (context.operation === 'refresh') {
    if (status === null && ['REFRESH_LOCK_UNAVAILABLE', 'REFRESH_SIGN_OUT_PENDING', 'REFRESH_USER_MISMATCH', 'SESSION_EXPIRED'].includes(code)) return code;
    if (status !== 401) return null;
    // The refresh endpoint uses REFRESH_TOKEN_* failures. A 401 from /me rejects the newly issued token.
    if (rejectedRefreshCodes.has(code) || endedSessionCodes.has(code) || rejectedTokenCodes.has(code) || code === 'TOKEN_EXPIRED') return code;
    return null;
  }

  if (context.operation !== 'request' || !context.usesSessionToken || context.callerSetAuthorization) return null;
  if (status !== 401) return null;
  if (endedSessionCodes.has(code) || rejectedTokenCodes.has(code)) return code;
  return code === 'TOKEN_EXPIRED' && context.method === 'GET' && context.afterRefresh && context.replayed ? code : null;
}

// A 5xx from POST refresh may come from the service that clears the cookie. The HTTP client
// cannot distinguish that from an upstream failure. Retain the original error for the caller.
export function refreshHoldKind(error) {
  if (error.outcomeUncertain || error.code === 'OUTCOME_UNCONFIRMED' || error.code === ERROR_CODES.INVALID_RESPONSE) return 'uncertain';
  if (error.status >= 500 && error.status <= 599) return 'service';
  return null;
}
