import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID = 'test-project';
const { getLegalText } = await import('../src/services/legalService.js');
const { consentText } = await import('../src/utils/consents.js');
const { LEGAL_TEXT } = await import('../src/firebase/legalText.js');
const { answer } = await import('../src/firebase/backend.js');

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const doc = (intro) => ({ title: 'T', intro, sections: [{ title: 'S', text: 'x' }] });
const legal = {
  version: 3,
  terms: { id: doc('Aturan'), en: doc('Rules') },
  privacy: { id: doc('Privasi'), en: doc('Privacy') },
  consents: { MARKETING_COMMUNICATIONS: { version: 2, id: 'Info produk', en: 'Product news' } },
};

test('the text is read without a token; "not published" is an answer, another failure stays a failure', async () => {
  let sent;
  globalThis.fetch = async (url, init) => {
    sent = { url: String(url), authorization: init.headers.Authorization };
    return new Response(JSON.stringify(legal), { status: 200 });
  };
  assert.equal((await getLegalText()).version, 3);
  assert.deepEqual(sent, { url: 'http://api.test/api/v1/legal', authorization: undefined });
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 'LEGAL_TEXT_NOT_PUBLISHED' } }), { status: 404 });
  assert.deepEqual(await getLegalText(), { version: null });
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 'DATABASE_BUSY' } }), { status: 503 });
  await assert.rejects(getLegalText(), { status: 503 });
  globalThis.fetch = async () => new Response('<h1>404</h1>', { status: 404 }); // the page of a gateway
  await assert.rejects(getLegalText(), { status: 404 });
});

test('a consent has a text only for exactly its version', () => {
  const terms = { purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', version: 3 };
  const marketing = { purposeCode: 'MARKETING_COMMUNICATIONS', policyKind: 'CONSENT', version: 2 };
  assert.equal(consentText(terms, legal), 'Aturan');
  assert.equal(consentText(marketing, legal), 'Info produk');
  for (const item of [{ ...terms, version: 4 }, { ...marketing, version: 1 }, { ...marketing, purposeCode: 'OPTIONAL_ANALYTICS' }]) assert.equal(consentText(item, legal), null);
  for (const nothing of [null, { version: null }]) assert.equal(consentText(terms, nothing), null);
});

test('the Firebase mode has the newest text of the backend and answers it without a token', async () => {
  const folder = new URL('../../../backend/legal-content/', import.meta.url);
  const newest = readdirSync(folder).filter((name) => name.endsWith('.json')).sort().at(-1);
  assert.deepEqual(LEGAL_TEXT, JSON.parse(readFileSync(new URL(newest, folder), 'utf8')));
  const text = await answer('/legal', {});
  assert.deepEqual(text.terms, LEGAL_TEXT.TERMS_ACCEPTANCE.terms);
  assert.equal(text.consents.OPTIONAL_ANALYTICS.version, text.version);
});
