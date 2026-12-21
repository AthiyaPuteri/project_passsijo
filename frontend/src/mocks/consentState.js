import { isRegisteredUser, findMockUserById } from './auth/index.js';
import { consents as seed } from './data/index.js';
import { USER_ID } from './data/anchor.js';

/**
 * The memory of the mock consents (Batch 18c): the decisions each user made, and a policy that can be published in a newer version. It follows the OpenAPI (GET and POST /me/consents; decisions are
 * append-only and the newest counts; a decision on an older version is OUTDATED) and the backend rules (backend/src/modules/consent, read only). The POLICIES are the synthetic ones of src/mocks/data/settings.js:
 * they are fixtures for contract behaviour, NOT an approved legal text, and their `textUri` is the contract's "simulated" address.
 *
 * Whose decisions are whose: a customer who registered (handlers/owner.js) starts with NO decision on any policy; every other caller is the demo customer, whose seed standing (data/settings.js) is shown as it was
 * before 18c until a decision of theirs is recorded. Memory only; reset after every test and by `bionsMock.resetSettings()`.
 *
 * ASUMSI: the backend's consent events carry more than the contract shows; ids here are a counter. TEST HOOK: `publishPolicyVersion` plays "a newer version was published meanwhile".
 */
const decisions = new Map(); //  `${userId}:${purposeCode}` -> { consentEventId, action, version, decidedAt }
const published = new Map(); //  purposeCode -> current version (only when it was raised)
let eventCounter = 0;

export function resetConsentMock() {
  decisions.clear();
  published.clear();
  eventCounter = 0;
}

const policyOf = (purposeCode) => seed.find((item) => item.purposeCode === purposeCode) ?? null;
const currentVersion = (policy) => published.get(policy.purposeCode) ?? policy.version;
const isIsolated = (userId) => userId !== null && isRegisteredUser(findMockUserById(userId));
const keyOf = (userId, purposeCode) => `${userId ?? USER_ID}:${purposeCode}`;

function standing(policy, decision, version) {
  if (!decision) return { status: 'NO_DECISION', permitted: false };
  if (decision.version !== version) return { status: 'OUTDATED', permitted: false };
  const status = { GRANT: 'GRANTED', REVOKE: 'REVOKED', ACCEPT: 'ACCEPTED', DECLINE: 'DECLINED' }[decision.action];
  return { status, permitted: decision.action === 'GRANT' || decision.action === 'ACCEPT' };
}

function viewOf(policy, userId) {
  const version = currentVersion(policy);
  const own = decisions.get(keyOf(userId, policy.purposeCode));
  const touched = own !== undefined || version !== policy.version;
  // The demo customer, untouched: the seed exactly as 17d showed it.
  if (!isIsolated(userId) && !touched) return structuredClone(policy);
  const last = own ?? (isIsolated(userId) ? null : policy.lastDecision);
  return { ...structuredClone(policy), version, ...standing(policy, last, version), lastDecision: last ? { ...last } : null };
}

/** The current policies with the standing of `userId` (null = the demo customer). */
export const listConsentsFor = (userId) => seed.map((policy) => viewOf(policy, userId));

/**
 * @returns {{ ok: true, status: 200 | 201, consent: object } | { ok: false, status: number, code: string, details?: object }}
 */
export function recordConsentFor(userId, { purposeCode, version, action }) {
  const policy = policyOf(purposeCode);
  if (!policy) return { ok: false, status: 404, code: 'POLICY_NOT_FOUND' };
  if (!policy.allowedActions.includes(action)) return { ok: false, status: 400, code: 'CONSENT_ACTION_NOT_ALLOWED' };
  const current = currentVersion(policy);
  if (version !== current) return { ok: false, status: 409, code: 'POLICY_VERSION_OUTDATED', details: { currentVersion: current } };
  const before = viewOf(policy, userId).lastDecision;
  if (before && before.action === action && before.version === current) return { ok: true, status: 200, consent: viewOf(policy, userId) };
  eventCounter += 1;
  decisions.set(keyOf(userId, purposeCode), { consentEventId: 1000 + eventCounter, action, version: current, decidedAt: new Date().toISOString() });
  return { ok: true, status: 201, consent: viewOf(policy, userId) };
}

/** TEST HOOK: a newer version of a policy is published (every earlier decision on it becomes OUTDATED). */
export function publishPolicyVersion(purposeCode) {
  const policy = policyOf(purposeCode);
  if (!policy) throw new RangeError(`Unknown policy ${String(purposeCode)}.`);
  published.set(purposeCode, currentVersion(policy) + 1);
  return currentVersion(policy);
}

/** Does the server's standing of `userId` permit the terms (TERMS_ACCEPTANCE accepted on the CURRENT version)? Used by the mock application, like the backend's `consent.isPermitted`. */
export function isTermsPermitted(userId) {
  const policy = policyOf('TERMS_ACCEPTANCE');
  return policy !== null && viewOf(policy, userId).permitted === true;
}
