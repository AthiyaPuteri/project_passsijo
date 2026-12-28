import { parseUtcInstant } from './dates.js';
import { checkReason } from './staffOpsContract.js';

/**
 * The approved terms and privacy policy (backend/docs/openapi.yaml: LegalText and StaffLegalText). Pure and strict: an answer that is not what the contract promises is refused as a whole, so nobody accepts half a text.
 *   GET  /legal                  -> LegalText (404 while no text is approved)
 *   GET  /staff/legal            -> { published: LegalText | null, waiting: the newest text while it waits for approval | null }
 *   POST /staff/legal/approval   body { textSha256, reason } -> the same
 * `text` is added to every document: the whole document as plain text, one way of writing it for the onboarding and the staff page. `draft` is only ever true in the mock API's answer.
 */
const LANGUAGES = Object.freeze(['id', 'en']);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const words = (value) => {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError('A legal text holds an empty or missing line.');
  return value;
};
const inBothLanguages = (value, read) => {
  if (!isObject(value)) throw new TypeError('A legal text is missing.');
  return Object.fromEntries(LANGUAGES.map((language) => [language, read(value[language])]));
};

function readDocument(value) {
  if (!isObject(value) || !Array.isArray(value.sections) || value.sections.length === 0) throw new TypeError('A legal document has no sections.');
  const intro = words(value.intro);
  const sections = value.sections.map((section) => ({ title: words(section?.title), text: words(section?.text) }));
  return { title: words(value.title), intro, sections, text: [intro, ...sections.map(({ title, text }, index) => `${index + 1}. ${title}\n${text}`)].join('\n\n') };
}

const isVersion = (value) => Number.isSafeInteger(value) && value > 0;
const readDocuments = (body) => ({ terms: inBothLanguages(body.terms, readDocument), privacy: inBothLanguages(body.privacy, readDocument) });

export function normalizeLegalText(body) {
  if (!isObject(body) || !isVersion(body.version) || !isObject(body.consents) || parseUtcInstant(body.publishedAt) === null) throw new TypeError('The answer is not a LegalText.');
  const consents = Object.fromEntries(Object.entries(body.consents).map(([purpose, consent]) => {
    if (!isVersion(consent?.version)) throw new TypeError('A consent text has no version.');
    return [purpose, { version: consent.version, ...inBothLanguages(consent, words) }];
  }));
  return { version: body.version, publishedAt: body.publishedAt, draft: body.draft === true, ...readDocuments(body), consents };
}

export function normalizeStaffLegalText(body) {
  if (!isObject(body) || body.published === undefined || body.waiting === undefined) throw new TypeError('The answer is not a StaffLegalText.');
  const { published, waiting } = body;
  if (waiting !== null && (!isObject(waiting.consents) || !isTextHash(waiting.textSha256))) throw new TypeError('The waiting text can not be approved.');
  return {
    published: published === null ? null : normalizeLegalText(published),
    waiting: waiting === null ? null : {
      name: words(waiting.name),
      textSha256: waiting.textSha256,
      ...readDocuments(waiting),
      consents: Object.fromEntries(Object.entries(waiting.consents).map(([purpose, consent]) => [purpose, inBothLanguages(consent, words)])),
    },
  };
}

export const isTextHash = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

/** The body of an approval: the hash of the text the admin read, and the reason, trimmed. */
export function buildLegalApproval({ textSha256, reason }, language = 'id') {
  const checked = checkReason(reason, language);
  const problems = { ...(checked.ok ? {} : { reason: checked.problem }), ...(isTextHash(textSha256) ? {} : { textSha256: 'invalid' }) };
  return Object.keys(problems).length > 0 ? { ok: false, problems } : { ok: true, body: { textSha256, reason: checked.value } };
}
