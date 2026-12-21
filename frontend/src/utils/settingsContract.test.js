// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { consents, notificationPreferences } from '../mocks/data/index.js';
import { normalizeConsents, normalizeNotificationPreferences } from './settingsContract.js';

const pref = (over = {}) => ({ category: 'ORDER', channel: 'IN_APP', enabled: true, locked: false, requiresConsent: null, consentGiven: null, deliveryAvailable: true, ...over });

describe('normalizeNotificationPreferences (OpenAPI NotificationPreference)', () => {
  it('accepts the mock dataset (24 rows) and keeps exactly the contract fields', () => {
    const rows = normalizeNotificationPreferences({ data: structuredClone(notificationPreferences) });
    expect(rows).toHaveLength(24);
    expect(Object.keys(rows[0]).sort()).toEqual(['category', 'channel', 'consentGiven', 'deliveryAvailable', 'enabled', 'locked', 'requiresConsent']);
  });
  it('optional requiresConsent and consentGiven default to null', () => {
    const { requiresConsent, consentGiven, ...rest } = pref();
    expect(requiresConsent).toBeNull();
    expect(consentGiven).toBeNull();
    expect(normalizeNotificationPreferences({ data: [rest] })[0]).toMatchObject({ requiresConsent: null, consentGiven: null });
  });
  it.each([
    ['not an object', null],
    ['no data list', {}],
    ['data is not a list', { data: {} }],
    ['a row that is not an object', { data: [1] }],
    ['an unknown category', { data: [pref({ category: 'GAMES' })] }],
    ['an unknown channel', { data: [pref({ channel: 'SMS' })] }],
    ['enabled missing', { data: [{ ...pref(), enabled: undefined }] }],
    ['locked as text', { data: [pref({ locked: 'yes' })] }],
    ['deliveryAvailable missing', { data: [{ ...pref(), deliveryAvailable: undefined }] }],
    ['an unknown consent purpose', { data: [pref({ requiresConsent: 'SOMETHING' })] }],
    ['consentGiven as text', { data: [pref({ consentGiven: 'x' })] }],
    ['the same category and channel twice', { data: [pref(), pref()] }],
    ['too many rows', { data: Array.from({ length: 201 }, (_, i) => pref({ category: i % 2 ? 'ORDER' : 'CASH' })) }],
  ])('rejects %s', (_name, body) => {
    expect(() => normalizeNotificationPreferences(body)).toThrow(TypeError);
  });
});

const consent = (over = {}) => ({ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 1, version: 1, status: 'ACCEPTED', permitted: true, allowedActions: ['ACCEPT'], publishedAt: '2026-12-01T00:00:00Z', lastDecision: null, textUri: '/x', textSha256: 'abc', ...over });

describe('normalizeConsents (OpenAPI Consent)', () => {
  it('accepts the mock dataset and does NOT keep the policy text URI or fingerprint', () => {
    const rows = normalizeConsents({ data: structuredClone(consents) });
    expect(rows).toHaveLength(consents.length);
    expect(JSON.stringify(rows)).not.toMatch(/textUri|textSha256|\/policies\//);
  });
  it('keeps the last decision, or null', () => {
    expect(normalizeConsents({ data: [consent({ lastDecision: { consentEventId: 3, action: 'ACCEPT', version: 1, decidedAt: '2026-12-02T00:00:00Z' } })] })[0].lastDecision).toEqual({ action: 'ACCEPT', version: 1, decidedAt: '2026-12-02T00:00:00Z' });
    expect(normalizeConsents({ data: [consent()] })[0].lastDecision).toBeNull();
  });
  it.each([
    ['no data list', {}],
    ['an unknown purpose', { data: [consent({ purposeCode: 'OTHER' })] }],
    ['an unknown kind', { data: [consent({ policyKind: 'X' })] }],
    ['version 0', { data: [consent({ version: 0 })] }],
    ['an unknown status', { data: [consent({ status: 'MAYBE' })] }],
    ['permitted as text', { data: [consent({ permitted: 'true' })] }],
    ['an unknown allowed action', { data: [consent({ allowedActions: ['DELETE'] })] }],
    ['a broken decision', { data: [consent({ lastDecision: { action: 'NOPE' } })] }],
    ['a policy twice', { data: [consent(), consent()] }],
  ])('rejects %s', (_name, body) => {
    expect(() => normalizeConsents(body)).toThrow(TypeError);
  });
  it('a missing publishedAt is null, not an error', () => {
    expect(normalizeConsents({ data: [consent({ publishedAt: undefined })] })[0].publishedAt).toBeNull();
  });
});
