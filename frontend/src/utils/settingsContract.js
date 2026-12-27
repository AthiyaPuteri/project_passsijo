/**
 * Pure helpers for the account data of Settings (Batch 17d). Source of the contract: backend/docs/openapi.yaml (read only):
 *   GET /me/notification-preferences   { data: [NotificationPreference] }     one row per offered category and channel
 *   GET /me/consents                   { data: [Consent] }                    the current policies and my standing
 *   GET /me/preferences                Preferences                            the display choices kept with the user (the text size is the browser's own zoom on the web, so it is dropped)
 * (GET /me is read with utils/authContract.js normalizeProfile.) Strict: an answer that is not what the contract promises throws a TypeError, which the service turns into INVALID_RESPONSE.
 * Nothing is invented: only fields of the contract are kept. The consent `textUri` and `textSha256` are deliberately NOT kept (the URI is "simulated" in the contract and the screen never opens it).
 *
 * No React, no store, no network.
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const PREFERENCE_CATEGORIES = Object.freeze(['ACCOUNT', 'ORDER', 'CASH', 'COMMUNITY', 'RESEARCH', 'SECURITY', 'SUPPORT', 'MARKETING']);
export const PREFERENCE_CHANNELS = Object.freeze(['IN_APP', 'PUSH', 'EMAIL']);
export const CONSENT_PURPOSES = Object.freeze(['PORTFOLIO_AI', 'ACCOUNT_LINK', 'OPTIONAL_ANALYTICS', 'WONDR_IDENTITY_SHARE', 'WONDR_PORTFOLIO_DISPLAY', 'TERMS_ACCEPTANCE', 'MARKETING_COMMUNICATIONS']);
export const CONSENT_KINDS = Object.freeze(['CONSENT', 'TERMS', 'NOTICE']);
export const CONSENT_STATUSES = Object.freeze(['NO_DECISION', 'OUTDATED', 'GRANTED', 'REVOKED', 'ACCEPTED', 'DECLINED']);
export const PREFERENCE_THEMES = Object.freeze(['SYSTEM', 'LIGHT', 'DARK']);
export const PREFERENCE_LANGUAGES = Object.freeze(['id', 'en']);
const CONSENT_ACTIONS = ['GRANT', 'REVOKE', 'ACCEPT', 'DECLINE'];
const MAX_ROWS = 200;

function fail(message) {
  throw new TypeError(`Invalid settings data: ${message}`);
}

const isPositiveInt = (value) => Number.isSafeInteger(value) && value > 0;

/** @returns {Array<{ category: string, channel: string, enabled: boolean, locked: boolean, requiresConsent: string | null, consentGiven: boolean | null, deliveryAvailable: boolean }>} */
export function normalizeNotificationPreferences(body) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  if (body.data.length > MAX_ROWS) fail('too many preferences');
  const seen = new Set();
  return body.data.map((raw) => {
    if (!isObject(raw)) fail('a preference must be an object');
    if (!PREFERENCE_CATEGORIES.includes(raw.category)) fail('category is not one of the contract values');
    if (!PREFERENCE_CHANNELS.includes(raw.channel)) fail('channel is not one of the contract values');
    for (const name of ['enabled', 'locked', 'deliveryAvailable']) if (typeof raw[name] !== 'boolean') fail(`${name} must be true or false`);
    const requiresConsent = raw.requiresConsent ?? null;
    if (requiresConsent !== null && !CONSENT_PURPOSES.includes(requiresConsent)) fail('requiresConsent is not a consent purpose');
    const consentGiven = raw.consentGiven ?? null;
    if (consentGiven !== null && typeof consentGiven !== 'boolean') fail('consentGiven must be true, false or null');
    const key = `${raw.category}|${raw.channel}`;
    if (seen.has(key)) fail('a preference is listed twice');
    seen.add(key);
    return { category: raw.category, channel: raw.channel, enabled: raw.enabled, locked: raw.locked, requiresConsent, consentGiven, deliveryAvailable: raw.deliveryAvailable };
  });
}

/** @returns {{ languageCode: 'id' | 'en', theme: 'SYSTEM' | 'LIGHT' | 'DARK', hideBalances: boolean, compactLayout: boolean, updatedAt: string | null }} `updatedAt` is null until the user saves for the first time */
export function normalizePreferences(body) {
  if (!isObject(body)) fail('the preferences must be an object');
  if (!PREFERENCE_LANGUAGES.includes(body.languageCode)) fail('languageCode is not one of the contract values');
  if (!PREFERENCE_THEMES.includes(body.theme)) fail('theme is not one of the contract values');
  for (const name of ['hideBalances', 'compactLayout']) if (typeof body[name] !== 'boolean') fail(`${name} must be true or false`);
  const updatedAt = body.updatedAt ?? null;
  if (updatedAt !== null && typeof updatedAt !== 'string') fail('updatedAt must be a time or null');
  return { languageCode: body.languageCode, theme: body.theme, hideBalances: body.hideBalances, compactLayout: body.compactLayout, updatedAt };
}

/** @returns {Array<{ purposeCode: string, policyKind: string, policyId: number, version: number, status: string, permitted: boolean, publishedAt: string | null, allowedActions: string[], lastDecision: { action: string, version: number, decidedAt: string } | null }>} */
export function normalizeConsents(body) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  if (body.data.length > MAX_ROWS) fail('too many consents');
  const seen = new Set();
  return body.data.map((raw) => {
    if (!isObject(raw)) fail('a consent must be an object');
    if (!CONSENT_PURPOSES.includes(raw.purposeCode)) fail('purposeCode is not one of the contract values');
    if (!CONSENT_KINDS.includes(raw.policyKind)) fail('policyKind is not one of the contract values');
    if (!isPositiveInt(raw.policyId) || !isPositiveInt(raw.version)) fail('policyId and version must be positive whole numbers');
    if (!CONSENT_STATUSES.includes(raw.status)) fail('status is not one of the contract values');
    if (typeof raw.permitted !== 'boolean') fail('permitted must be true or false');
    const allowedActions = raw.allowedActions ?? [];
    if (!Array.isArray(allowedActions) || allowedActions.some((action) => !CONSENT_ACTIONS.includes(action))) fail('allowedActions is not a list of contract values');
    let lastDecision = null;
    if (raw.lastDecision !== null && raw.lastDecision !== undefined) {
      const decision = raw.lastDecision;
      if (!isObject(decision) || !CONSENT_ACTIONS.includes(decision.action) || !isPositiveInt(decision.version) || typeof decision.decidedAt !== 'string') fail('lastDecision is not a decision');
      lastDecision = { action: decision.action, version: decision.version, decidedAt: decision.decidedAt };
    }
    if (seen.has(raw.purposeCode)) fail('a policy is listed twice');
    seen.add(raw.purposeCode);
    const publishedAt = typeof raw.publishedAt === 'string' && raw.publishedAt !== '' ? raw.publishedAt : null;
    return { purposeCode: raw.purposeCode, policyKind: raw.policyKind, policyId: raw.policyId, version: raw.version, status: raw.status, permitted: raw.permitted, publishedAt, allowedActions: [...allowedActions], lastDecision };
  });
}
