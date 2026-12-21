/**
 * Numbers that govern the mock authentication. They copy the DEFAULTS of the backend (backend/src/config.js and
 * modules/identity, read only), which the backend can change by configuration.
 * ASUMSI: the real values of a deployment may differ; verify in Batch 22. See docs/mock-assumptions.md (A31).
 */
export const ACCESS_TOKEN_TTL_SECONDS = 900; // ACCESS_TOKEN_TTL_SECONDS: a 15-minute access token
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // SESSION_TTL_SECONDS: the session ends 7 days after sign-in (absolute, not sliding)
export const CODE_TTL_SECONDS = 600; // SIGN_IN_CODE_TTL_SECONDS: an e-mailed code is valid for 10 minutes
export const MAX_CODE_ATTEMPTS = 5; // device.rules.js MAX_CODE_ATTEMPTS: tries per code
export const CODES_PER_WINDOW = 5; // SIGN_IN_CODES_PER_15_MIN: codes that may be sent per window
export const CODE_WINDOW_SECONDS = 15 * 60;
export const LOGIN_MAX_FAILED_ATTEMPTS = 5; // wrong passwords before the account is locked
export const LOGIN_LOCK_SECONDS = 900; // LOGIN_LOCK_SECONDS: how long the lock lasts
export const PASSWORD_MIN_LENGTH = 15; // PASSWORD_MIN_LENGTH: the DEFAULT of the backend (the contract says "15 by default"); a real deployment may differ
export const PASSWORD_MAX_BYTES = 72; // bcrypt reads at most 72 bytes; longer passwords are refused, not cut

export const REFRESH_STATUSES = Object.freeze(['ACTIVE', 'ROTATED', 'REVOKED']);
export const SESSION_STATUSES = Object.freeze(['ACTIVE', 'REVOKED', 'EXPIRED']);
export const DEVICE_STATUSES = Object.freeze(['TRUSTED', 'NEW', 'REVOKED']);
