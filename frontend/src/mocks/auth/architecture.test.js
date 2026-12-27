// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const all = walk(src).filter((p) => /\.jsx?$/.test(p));
const isTest = (p) => /\.test\.jsx?$/.test(p);
const authFiles = all.filter((p) => rel(p).startsWith('src/mocks/auth/') && !isTest(p));
const read = (p) => strip(readFileSync(p, 'utf8'));

describe('the mock authentication stays inside the mock layer (Batch 8b-1)', () => {
  it('has exactly the expected modules', () => {
    expect(authFiles.map((p) => rel(p).split('/').pop()).sort()).toEqual(['clock.js', 'constants.js', 'credentials.js', 'index.js', 'staffUsers.js', 'state.js', 'users.js']);
  });

  it('imports only the mock layer and pure utilities: no store, service, component, app code or router', () => {
    for (const file of authFiles) {
      const imports = [...read(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
      for (const target of imports) {
        expect(target, `${rel(file)} imports ${target}`).toMatch(/^\.\.?\/(?!.*(stores|services|hooks|components|app|test)\/)/);
      }
      expect(imports.filter((i) => /msw|react|zustand/.test(i)), rel(file)).toEqual([]);
    }
  });

  it('holds state only: no msw, no route, no HTTP answer (the handlers are src/mocks/handlers/auth.js)', () => {
    for (const file of authFiles) expect(read(file), rel(file)).not.toMatch(/HttpResponse|\bhttp\.(get|post|put|patch|delete)\b|apiPath|new Response|Set-Cookie/i);
    expect(all.map(rel).filter((p) => /mocks\/handlers\/auth/.test(p))).toEqual(['src/mocks/handlers/auth.js']);
  });

  it('never touches browser storage, real cookies or the window, and never logs', () => {
    for (const file of authFiles) {
      expect(read(file), rel(file)).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|\bwindow\b|globalThis\.|console\./);
    }
  });

  it('is not imported by any application code: only the mock layer (browser.js, the auth, bearer, support and /me handlers) and the shared test setup (mockServer, mockSignIn, routerHelpers) use it', () => {
    const importers = all
      .filter((p) => !rel(p).startsWith('src/mocks/auth/'))
      .filter((p) => /mocks\/auth|\.\/auth\/index\.js|from '\.\/auth\//.test(readFileSync(p, 'utf8')))
      .map(rel)
      .filter((p) => !isTest(join(root, p)))
      .sort();
    expect(importers).toEqual(['src/mocks/browser.js', 'src/mocks/consentState.js', 'src/mocks/handlers/auth.js', 'src/mocks/handlers/bearer.js', 'src/mocks/handlers/community.js', 'src/mocks/handlers/onboarding.js', 'src/mocks/handlers/owner.js', 'src/mocks/handlers/research.js', 'src/mocks/handlers/staffConsole.js', 'src/mocks/handlers/staffGate.js', 'src/mocks/handlers/staffModeration.js', 'src/mocks/handlers/staffOps.js', 'src/mocks/handlers/staffResearch.js', 'src/mocks/handlers/staffSupport.js', 'src/mocks/handlers/support.js', 'src/mocks/handlers/user.js', 'src/mocks/onboardingState.js', 'src/mocks/staffConsoleState.js', 'src/mocks/staffOpsState.js', 'src/test/mockServer.js', 'src/test/mockSignIn.js', 'src/test/routerHelpers.jsx', 'src/test/staffFixtures.js']);
  });
});

describe('the mock credentials (assumption A32)', () => {
  it('exist only in credentials.js, with names that start with MOCK_ONLY_', () => {
    const holders = all.filter((p) => !isTest(p) && /MOCK_ONLY_[A-Z_]+\s*=/.test(readFileSync(p, 'utf8'))).map(rel);
    expect(holders).toEqual(['src/mocks/auth/credentials.js']);
    const names = [...read(join(src, 'mocks', 'auth', 'credentials.js')).matchAll(/export const (\w+)\s*=\s*'/g)].map((m) => m[1]);
    expect(names.sort()).toEqual(['MOCK_ONLY_SIGN_IN_PHRASE', 'MOCK_ONLY_VERIFICATION_CODE']);
  });

  it('are obviously made up', () => {
    const text = readFileSync(join(src, 'mocks', 'auth', 'credentials.js'), 'utf8');
    expect(text).toMatch(/MOCK_ONLY_SIGN_IN_PHRASE = 'mock-only-/);
    expect(text).toMatch(/MOCK_ONLY_VERIFICATION_CODE = '\d{6}'/);
  });

  it('are used by the mock layer only, never by application code, and the literals appear nowhere else', () => {
    const phrase = 'mock-only-sign-in-phrase';
    for (const file of all.filter((p) => !isTest(p) && !rel(p).startsWith('src/mocks/') && !rel(p).startsWith('src/test/'))) {
      const text = readFileSync(file, 'utf8');
      expect(text, rel(file)).not.toMatch(/MOCK_ONLY_|mock-only-sign-in/);
    }
    const literal = all.filter((p) => !isTest(p) && readFileSync(p, 'utf8').includes(phrase)).map(rel);
    expect(literal).toEqual(['src/mocks/auth/credentials.js']);
  });

  it('are not part of the business dataset of Batch 5', () => {
    for (const file of all.filter((p) => rel(p).startsWith('src/mocks/data/'))) {
      expect(readFileSync(file, 'utf8'), rel(file)).not.toMatch(/MOCK_ONLY_|mock-only|424242/);
    }
  });

  it('no other credential-like literal exists in the mock layer', () => {
    for (const file of all.filter((p) => rel(p).startsWith('src/mocks/') && !isTest(p))) {
      const text = read(file);
      expect(text, rel(file)).not.toMatch(/(?:password|secret|api[_-]?key)\s*[:=]\s*['"][^'"]+['"]/i);
      expect(text, rel(file)).not.toMatch(/Bearer\s+[A-Za-z0-9._-]{10,}/);
    }
  });

  it('the production-isolation test knows the new strings (checked in productionIsolation.test.js)', () => {
    expect(readFileSync(join(src, 'mocks', 'productionIsolation.test.js'), 'utf8')).toMatch(/mock-only-sign-in-phrase/);
  });
});
