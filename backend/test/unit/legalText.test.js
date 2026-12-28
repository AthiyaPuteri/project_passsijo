/** Every text file has what the web and the phone draw: both languages, the same sections, no unfilled placeholder. */
import { expect, test } from '@jest/globals';
import { loadLegalTexts } from '../../src/modules/consent/legalText.service.js';

test('the legal texts are complete in both languages', () => {
  const files = loadLegalTexts();
  expect(files.length).toBeGreaterThan(0);
  expect(files.map((file) => file.name)).toEqual(files.map((file) => file.name).sort().reverse());
  for (const { name, texts } of files) {
    const { TERMS_ACCEPTANCE: documents, ...consents } = texts;
    expect(name).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const document of [documents.terms, documents.privacy]) {
      expect(document.en.sections).toHaveLength(document.id.sections.length);
      for (const { title, intro, sections } of [document.id, document.en]) {
        for (const text of [title, intro, ...sections.flatMap((section) => [section.title, section.text])]) expect(text.trim()).toBeTruthy();
      }
    }
    for (const text of Object.values(consents)) expect(text.id.trim() && text.en.trim()).toBeTruthy();
    expect(JSON.stringify(texts)).not.toMatch(/\[[^\]"]*\]|\bdraf\b|\bdraft\b/i);
  }
});
