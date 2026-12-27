import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRAFT_LEGAL_TEXT } from './draftLegalText.js';
import { getConsentText, getLegalContent } from './legalContent.js';

afterEach(() => vi.unstubAllEnvs());

describe('the legal text (D-04, revised 2026-12-22)', () => {
  it.each(['terms', 'privacy'])('%s: with a real backend there is no text, because none is approved', (name) => {
    vi.stubEnv('VITE_API_MODE', 'real');
    expect(getLegalContent(name, 'id')).toBeNull();
    expect(getLegalContent(name, 'en')).toBeNull();
  });

  it('a build with no API mode at all shows no draft either', () => {
    vi.stubEnv('VITE_API_MODE', '');
    vi.stubEnv('DEV', false);
    expect(getLegalContent('terms')).toBeNull();
  });

  it.each([['terms', 'id', /draf/], ['terms', 'en', /draft/], ['privacy', 'id', /draf/], ['privacy', 'en', /draft/]])('%s (%s): with the mock API a draft that says it is one, in the title and the first paragraph', (name, language, word) => {
    vi.stubEnv('VITE_API_MODE', 'mock');
    const content = getLegalContent(name, language);
    expect(content.draft).toBe(true);
    expect(content.title).toMatch(word);
    expect(content.intro).toMatch(word);
    expect(content.text.startsWith(content.intro)).toBe(true);
    for (const section of content.sections) expect(content.text).toContain(`${section.title}\n${section.text}`);
  });

  it('an optional consent has a sentence with the mock API only, in both languages', () => {
    vi.stubEnv('VITE_API_MODE', 'mock');
    expect(getConsentText('MARKETING_COMMUNICATIONS', 'id')).toMatch(/promosi/);
    expect(getConsentText('MARKETING_COMMUNICATIONS', 'en')).toMatch(/promotions/);
    expect(getConsentText('TERMS_ACCEPTANCE')).toBeNull();
    vi.stubEnv('VITE_API_MODE', 'real');
    expect(getConsentText('MARKETING_COMMUNICATIONS')).toBeNull();
  });

  it('both languages have the same sections, each with words', () => {
    for (const document of Object.values(DRAFT_LEGAL_TEXT)) {
      expect(document.en.sections).toHaveLength(document.id.sections.length);
      for (const section of [...document.id.sections, ...document.en.sections]) expect(section.title.trim() && section.text.trim()).toBeTruthy();
    }
  });
});
