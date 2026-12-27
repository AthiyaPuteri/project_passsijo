import { DRAFT_CONSENT_TEXT, DRAFT_LEGAL_TEXT } from './draftLegalText.js';

/**
 * The text of the Terms of Service and the Privacy Policy (decision D-04, revised 2026-12-22): the ONE source for the terms step of the onboarding and for /terms and /privacy, so they never show different texts.
 *
 *  - APPROVED is empty: no approved text exists yet. When legal supplies one, put it here as `{ terms: { id: { title, intro, sections }, en: … }, privacy: … }` and it is used in every build. The text must belong to the policy
 *    version the server lists (GET /me/consents `version`), because that is the version an acceptance is recorded for.
 *  - The draft (draftLegalText.js) is used ONLY with the mock API: a development server and the public demo. With a real backend there is no text, so the terms step stays disabled and nobody's acceptance of a draft is recorded.
 *    VITE_API_MODE is a constant in a build, so the bundler drops the draft from a real one. No address, storage key or feature flag changes this.
 */
const APPROVED = Object.freeze({ terms: null, privacy: null });

/**
 * @param {'terms' | 'privacy'} name
 * @param {'id' | 'en'} [language]
 * @returns {{ title: string, intro: string, sections: { title: string, text: string }[], text: string, draft: boolean } | null} `text` is the whole document as plain text; null when there is no text to show
 */
export function getLegalContent(name, language = 'id') {
  const approved = APPROVED[name];
  if (approved) return withText(approved[language], false);
  // written out here, not in a helper: only then does the bundler see that it is false in a real build and leave the draft out
  if (import.meta.env.VITE_API_MODE === 'mock' || (import.meta.env.DEV && !import.meta.env.VITE_API_MODE)) return withText(DRAFT_LEGAL_TEXT[name][language], true);
  return null;
}

/** What an optional consent allows, for Pengaturan; null when no text exists, and then it can only be withdrawn: nobody agrees to a text they could not read. */
export function getConsentText(purposeCode, language = 'id') {
  if (import.meta.env.VITE_API_MODE === 'mock' || (import.meta.env.DEV && !import.meta.env.VITE_API_MODE)) return DRAFT_CONSENT_TEXT[purposeCode]?.[language] ?? null;
  return null;
}

function withText(content, draft) {
  const text = [content.intro, ...content.sections.map((section, index) => `${index + 1}. ${section.title}\n${section.text}`)].join('\n\n');
  return { ...content, text, draft };
}
