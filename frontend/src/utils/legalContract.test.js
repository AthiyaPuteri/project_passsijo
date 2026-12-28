import { describe, expect, it } from 'vitest';
import { DRAFT_CONSENT_TEXT, DRAFT_LEGAL_TEXT } from '../mocks/data/legalText.js';
import { buildLegalApproval, normalizeLegalText, normalizeStaffLegalText } from './legalContract.js';

const HASH = 'a'.repeat(64);
const consents = { MARKETING_COMMUNICATIONS: { version: 2, id: 'Info promosi', en: 'Promotions' } };
const text = (change = {}) => ({ version: 3, publishedAt: '2026-12-28T01:00:00Z', ...DRAFT_LEGAL_TEXT, consents, ...change });
const waiting = { name: '2026-12-28', textSha256: HASH, ...DRAFT_LEGAL_TEXT, consents: DRAFT_CONSENT_TEXT };

describe('the approved legal text (GET /legal)', () => {
  it('keeps both documents in both languages and adds the whole text of each', () => {
    const legal = normalizeLegalText(text());
    expect(legal).toMatchObject({ version: 3, draft: false, consents });
    for (const name of ['terms', 'privacy']) {
      for (const language of ['id', 'en']) {
        const content = legal[name][language];
        expect(content.text.startsWith(content.intro)).toBe(true);
        for (const section of content.sections) expect(content.text).toContain(`${section.title}\n${section.text}`);
      }
    }
  });

  it.each([
    ['no version', { version: undefined }], ['no time', { publishedAt: 'yesterday' }], ['no privacy policy', { privacy: undefined }], ['one language only', { terms: { id: DRAFT_LEGAL_TEXT.terms.id } }],
    ['no sections', { terms: { ...DRAFT_LEGAL_TEXT.terms, en: { title: 'T', intro: 'I', sections: [] } } }], ['an empty line', { terms: { ...DRAFT_LEGAL_TEXT.terms, en: { title: 'T', intro: 'I', sections: [{ title: 'A', text: ' ' }] } } }],
    ['a consent without a version', { consents: { MARKETING_COMMUNICATIONS: { id: 'a', en: 'b' } } }], ['no consents', { consents: undefined }],
  ])('refuses an answer with %s as a whole', (_, change) => {
    expect(() => normalizeLegalText(text(change))).toThrow(TypeError);
  });
});

describe('the approval (GET /staff/legal, POST /staff/legal/approval)', () => {
  it('reads what is in force and what waits; each may be missing', () => {
    expect(normalizeStaffLegalText({ published: null, waiting })).toMatchObject({ published: null, waiting: { name: '2026-12-28', textSha256: HASH } });
    expect(normalizeStaffLegalText({ published: text(), waiting: null }).waiting).toBeNull();
    for (const body of [{}, { published: null }, { published: null, waiting: { ...waiting, textSha256: 'short' } }, null]) expect(() => normalizeStaffLegalText(body)).toThrow(TypeError);
  });

  it('is sent with the hash of the text that was read and a trimmed reason', () => {
    expect(buildLegalApproval({ textSha256: HASH, reason: '  Sudah dibaca lengkap ' })).toEqual({ ok: true, body: { textSha256: HASH, reason: 'Sudah dibaca lengkap' } });
    expect(buildLegalApproval({ textSha256: HASH, reason: 'ok' }).problems).toHaveProperty('reason');
    expect(buildLegalApproval({ textSha256: 'x', reason: 'Sudah dibaca lengkap' }).problems).toHaveProperty('textSha256');
  });
});

it('the draft of the demo says it is one, in the title and the first paragraph, and both languages have the same sections', () => {
  for (const document of Object.values(DRAFT_LEGAL_TEXT)) {
    expect(document.en.sections).toHaveLength(document.id.sections.length);
    for (const [language, word] of [['id', /draf/], ['en', /draft/]]) for (const part of [document[language].title, document[language].intro]) expect(part).toMatch(word);
  }
});
