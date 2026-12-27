// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The boundaries of the onboarding (Batch 18c): presentation, the one write door, the closed allowlist, and the places that may send a customer to /onboarding. */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const rel = (path) => relative(root, path).replaceAll('\\', '/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (file) => strip(readFileSync(join(root, file), 'utf8'));
const importsOf = (file) => [...read(file).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]).sort();
const all = walk(join(root, 'src')).map(rel);
const sources = all.filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file) && !file.startsWith('src/mocks/') && !file.startsWith('src/test/'));

const PRESENTATION = ['OnboardingPage.jsx', 'ConsentStep.jsx', 'OnboardingStepper.jsx', 'onboardingModel.js'].map((name) => `src/features/onboarding/${name}`);

describe('presentation', () => {
  it('imports no service, store, router, transport or mock, and starts no request', () => {
    for (const file of PRESENTATION) {
      expect(importsOf(file).filter((i) => /services\/|stores\/|react-router|mocks\/|config|hooks\//.test(i)), file).toEqual([]);
      expect(read(file), file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|useAuthStore|getHttpClient|getOnboarding/);
    }
  });
  it('keeps nothing in the browser, starts no timer and logs nothing (D-06: no answer or progress is stored)', () => {
    for (const file of sources.filter((name) => name.startsWith('src/features/onboarding/'))) {
      expect(read(file), file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|BroadcastChannel/);
      expect(read(file), file).not.toMatch(/\bset(Timeout|Interval)\s*\(|console\./);
    }
  });
  it('has no router, and no navigation: moving between /app and /onboarding is done by the route components', () => {
    for (const file of sources.filter((name) => name.startsWith('src/features/onboarding/'))) {
      expect(read(file), file).not.toMatch(/react-router|useNavigate|<Navigate|window\.location|history\./);
    }
  });
  it('the endpoints of the risk questionnaire and the application appear only in the onboarding contract, reads and write allowlist (Batch 18d)', () => {
    const allowed = ['src/services/onboardingApi.js', 'src/services/onboardingWritePolicy.js', 'src/services/onboardingWriteApi.js'];
    for (const file of sources) {
      if (allowed.includes(file)) continue;
      expect(read(file), file).not.toMatch(/['"`]\/(risk-assessments|risk-questionnaire|applications)['"`]/);
    }
  });
  it('writes nothing of the questionnaire to the browser: the answers live in the memory of the step (D-06)', () => {
    for (const file of ['src/features/onboarding/useRiskAssessment.js', 'src/features/onboarding/RiskStep.jsx', 'src/features/onboarding/RiskQuestion.jsx', 'src/features/onboarding/riskModel.js']) {
      expect(read(file), file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|BroadcastChannel/);
    }
    expect(read('src/features/onboarding/applicationIntent.js')).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|BroadcastChannel|setTimeout|setInterval/);
  });
  it('invents no consent: no purpose code other than the terms in the onboarding files', () => {
    for (const file of sources.filter((name) => name.startsWith('src/features/onboarding/'))) {
      expect(read(file), file).not.toMatch(/MARKETING_COMMUNICATIONS|OPTIONAL_ANALYTICS|PORTFOLIO_AI|ACCOUNT_LINK|WONDR_|PRIVACY/);
    }
  });
  it('has no hardcoded money: the initial balance is never written here (D-10)', () => {
    for (const file of sources.filter((name) => name.startsWith('src/features/onboarding/'))) {
      expect(read(file), file).not.toMatch(/Rp\s?\d|\b\d{1,3}(\.\d{3}){2,}\b|\b\d{7,}\b|startingCash/i);
    }
  });
});

describe('the terms text (D-04, revised 2026-12-22: a marked draft for the mock API only)', () => {
  it('has no approved text yet, and nothing but the API mode of the build decides whether the draft is shown', () => {
    const text = read('src/features/legal/legalContent.js');
    expect(text).toMatch(/const APPROVED = Object\.freeze\(\{ terms: null, privacy: null \}\);/);
    expect(new Set([...text.matchAll(/import\.meta\.env\.(\w+)/g)].map((m) => m[1]))).toEqual(new Set(['VITE_API_MODE', 'DEV']));
    expect(text).not.toMatch(/location|URLSearchParams|process\.env|localStorage|sessionStorage|window\./);
  });
  it('the draft is reached only through legalContent.js, and that only by the two routes that show the text and the consents of Pengaturan (its version)', () => {
    expect(sources.filter((file) => importsOf(file).some((i) => /draftLegalText/.test(i)))).toEqual(['src/features/legal/legalContent.js']);
    expect(sources.filter((file) => importsOf(file).some((i) => /legalContent/.test(i))).sort()).toEqual(['src/app/pages/LegalRoute.jsx', 'src/app/pages/OnboardingRoute.jsx', 'src/features/settings/useSettingsReads.js']);
  });
  it('the route is the only place that supplies the content, and it supplies only getLegalContent()', () => {
    expect(read('src/app/pages/OnboardingRoute.jsx')).toMatch(/const content = getLegalContent\('terms', useLanguage\(\)\);/);
    expect(read('src/app/pages/OnboardingRoute.jsx')).not.toMatch(/(const|let|var)\s+content\s*=\s*\{/);
  });
});

describe('the write door (D-07)', () => {
  it('only the three hooks of the onboarding writes import the onboarding write setup: the consent, the risk assessment and the application', () => {
    expect(sources.filter((file) => importsOf(file).some((i) => /onboardingWriteSetup/.test(i))).sort()).toEqual(['src/features/onboarding/useApplicationSubmission.js', 'src/features/onboarding/useConsentAcceptance.js', 'src/features/onboarding/useRiskAssessment.js']);
  });
  it('the setup, the transport, the policy and the API import only what they must', () => {
    expect(importsOf('src/services/onboardingWriteTransport.js')).toEqual(['../utils/onboardingContract.js', './appError.js', './onboardingWritePolicy.js']);
    expect(importsOf('src/services/onboardingWritePolicy.js')).toEqual(['../utils/onboardingContract.js', '../utils/settingsContract.js']);
    expect(importsOf('src/services/onboardingWriteApi.js')).toEqual(['../utils/onboardingContract.js', './appError.js']);
    expect(importsOf('src/services/onboardingWriteSetup.js')).toEqual(['../stores/useAuthStore.js', './authServices.js', './onboardingWriteApi.js', './onboardingWriteTransport.js', './readTransport.js']);
  });
  it('no other file knows the onboarding transport or its allowlist', () => {
    for (const name of ['onboardingWriteTransport', 'onboardingWritePolicy', 'onboardingWriteApi']) {
      const importers = sources.filter((file) => importsOf(file).some((i) => i.endsWith(`/${name}.js`)));
      expect(importers.every((file) => file.startsWith('src/services/onboarding')), `${name}: ${importers.join(', ')}`).toBe(true);
    }
  });
  it('the allowlist has THREE operations: the terms only, the risk assessment and the application; one header policy each', () => {
    const text = read('src/services/onboardingWritePolicy.js');
    expect([...text.matchAll(/name: '(\w+)'/g)].map((m) => m[1])).toEqual(['recordConsent', 'submitRiskAssessment', 'submitApplication']);
    expect([...text.matchAll(/idempotency: '(\w+)'/g)].map((m) => m[1])).toEqual(['none', 'none', 'required']);
    expect(text).toMatch(/body\.purposeCode === TERMS/);
    expect(text).toMatch(/body\.action === 'ACCEPT'/);
    for (const file of ['src/services/onboardingWritePolicy.js', 'src/services/onboardingWriteTransport.js', 'src/services/onboardingWriteApi.js', 'src/services/onboardingWriteSetup.js']) {
      expect(read(file), file).not.toMatch(/randomUUID|Authorization|accessToken|refreshToken/i);
      expect(read(file), file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|console\./);
      expect(read(file), file).not.toMatch(/\bset(Timeout|Interval)\s*\(/);
    }
  });
  it('the ONE header this transport sets is the Idempotency-Key of the application; no other file of the services sets it', () => {
    expect([...read('src/services/onboardingWriteTransport.js').matchAll(/'Idempotency-Key'/g)]).toHaveLength(1);
    for (const file of ['src/services/onboardingWritePolicy.js', 'src/services/onboardingWriteApi.js', 'src/services/onboardingWriteSetup.js', 'src/services/accountWriteTransport.js', 'src/services/communityTransport.js']) {
      expect(read(file), file).not.toMatch(/'Idempotency-Key'/);
    }
  });
  it('the Idempotency-Key is made in ONE place, in memory, once per intent (applicationIntent.js), and nowhere else', () => {
    expect(sources.filter((file) => /randomUUID/.test(read(file)))).toEqual(expect.arrayContaining(['src/features/onboarding/applicationIntent.js']));
    expect(sources.filter((file) => file.startsWith('src/features/onboarding/') && /randomUUID/.test(read(file)))).toEqual(['src/features/onboarding/applicationIntent.js']);
  });
  it('the transport sends every write with replay never and a mandatory generation', () => {
    const text = read('src/services/onboardingWriteTransport.js');
    expect(text).toMatch(/replay: 'never'/);
    expect(text).toMatch(/auth: 'bearer'/);
    expect(text).toMatch(/Number\.isInteger\(generation\)/);
  });
});

describe('the existing transports are NOT widened', () => {
  it('the non-trading, order, community, registration and auth transports do not mention the consent write or the onboarding transport', () => {
    for (const file of ['src/services/accountWritePolicy.js', 'src/services/accountWriteTransport.js', 'src/services/orderWritePolicy.js', 'src/services/orderTransport.js', 'src/services/communityWritePolicy.js', 'src/services/communityTransport.js', 'src/services/registrationWritePolicy.js', 'src/services/registrationWriteTransport.js', 'src/services/authTransport.js']) {
      expect(read(file), file).not.toMatch(/me\/consents|onboardingWrite|recordConsent/);
    }
  });
  it('the non-trading write allowlist is its twelve operations', async () => {
    const { WRITE_OPERATIONS } = await import('../../services/accountWritePolicy.js');
    expect(WRITE_OPERATIONS.map((operation) => operation.name).sort()).toEqual(['addWatchlistItem', 'changeNotifications', 'createWatchlist', 'decideConsent', 'deleteWatchlist', 'markAllNotificationsRead', 'markNotificationRead', 'removeWatchlistItem', 'renameDevice', 'requestStatement', 'revokeDevice', 'savePreferences']);
  });
  it('the onboarding reads are GET only: the read service has no write', () => {
    const text = read('src/services/onboardingApi.js');
    expect(text).not.toMatch(/\.post\(|\.put\(|\.patch\(|\.delete\(/);
  });
});

describe('who may send a customer to /onboarding (D-05)', () => {
  it('only the index of /app does, by redirect, once the server confirmed there is no account', () => {
    const mentions = sources.filter((file) => /['"`]\/onboarding['"`]/.test(read(file)));
    // PublicLayout only RECOGNISES the path to draw "Masuk sebagai ... Keluar" (it navigates nowhere); DashboardRoute is the one redirect.
    expect(mentions.sort()).toEqual(['src/app/layouts/PublicLayout.jsx', 'src/app/pages/DashboardRoute.jsx']);
    expect(read('src/app/layouts/PublicLayout.jsx')).not.toMatch(/<Navigate|useNavigate|navigate\(/);
    expect(read('src/app/pages/DashboardRoute.jsx')).toMatch(/accountsConfirmedEmpty\(sections\)\) return <Navigate to="\/onboarding" replace \/>/);
  });
  it('/onboarding is never an allowed "next" destination after signing in (the server decides when it applies)', async () => {
    const { REDIRECT_ALLOWLIST } = await import('../../app/routePolicy.js');
    expect(REDIRECT_ALLOWLIST).not.toContain('/onboarding');
  });
  it('the route of /onboarding sends away only a customer who has an account, to /app', () => {
    const text = read('src/app/pages/OnboardingRoute.jsx');
    expect(text).toMatch(/onboarding\.state === 'existingAccount' && application\.status !== 'confirmed'\) return <Navigate to="\/app" replace \/>/);
    expect((text.match(/<Navigate/g) ?? []).length).toBe(1);
  });
});

describe('the mock ownership gate', () => {
  it('is registered BEFORE every business handler, and after the sign-in and /me handlers', () => {
    const text = read('src/mocks/handlers/index.js');
    const order = [...text.matchAll(/\.\.\.(\w+Handlers)/g)].map((m) => m[1]);
    expect(order.indexOf('ownershipHandlers')).toBeGreaterThan(order.indexOf('userHandlers'));
    for (const name of order.filter((item) => !['authHandlers', 'userHandlers', 'ownershipHandlers'].includes(item))) {
      expect(order.indexOf('ownershipHandlers'), name).toBeLessThan(order.indexOf(name));
    }
  });
});

describe('no way to switch the consent on, and no test hook on the page (Batch 18e, D-04)', () => {
  const TEST_HOOKS = ['recordConsentFor', 'publishPolicyVersion', 'setApplicationReview', 'approvePendingApplicationFor', 'expireAssessmentsFor', 'setRegistrationResponseLost', 'recordAssessmentFor', 'submitApplicationFor', 'setCodeDeliveryFailing', 'setBrowserDevice'];
  it('window.bionsMock offers only resets and scenarios: no consent, assessment, application or registration hook', () => {
    const text = read('src/mocks/browser.js');
    const start = text.indexOf('target.bionsMock = Object.freeze({');
    expect(start).toBeGreaterThan(-1);
    const block = text.slice(start, text.indexOf('});', start) + 3);
    for (const name of TEST_HOOKS) expect(block, name).not.toContain(name);
    expect(block).toMatch(/resetAuth/);
  });
  it('the test hooks are imported only by the mock layer (and tests), never by application code', () => {
    const app = sources.filter((file) => !file.startsWith('src/mocks/'));
    for (const file of app) {
      const text = read(file); // read and stripped ONCE per file (it was once per file and hook: the same assertions, ten times fewer reads; the test sat close to its 5 s limit and the files of Batch 21c tipped it over)
      for (const name of TEST_HOOKS) expect(text, `${file} ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
  it('the onboarding and registration code reads no address, query, hash, storage, environment or window property to decide anything about the terms', () => {
    for (const file of sources.filter((name) => name.startsWith('src/features/onboarding/') || /features\/auth\/(Register|useRegister|registerModel|registrationHandoff)/.test(name))) {
      expect(read(file), file).not.toMatch(/useSearchParams|URLSearchParams|location\.(search|hash|href)|import\.meta\.env|process\.env|window\.|globalThis\.(?!crypto)/);
    }
  });
  it('an acceptance can only be sent by the consent hook, and only when it is given authoritative content', () => {
    expect(sources.filter((file) => /acceptTerms\(/.test(read(file)))).toEqual(['src/features/onboarding/useConsentAcceptance.js', 'src/services/onboardingWriteApi.js']);
    expect(read('src/features/onboarding/useConsentAcceptance.js')).toMatch(/contentAvailable !== true/);
  });
});

describe('no import cycle in the registration and onboarding code (Batch 18e)', () => {
  const inScope = (file) => /^src\/features\/onboarding\//.test(file) || /^src\/features\/auth\/(Register|PasswordField|useRegister|registerModel|registerActions|registrationHandoff)/.test(file)
    || /^src\/services\/(onboarding|register|registration)/.test(file) || /^src\/utils\/(onboardingContract|registerContract)/.test(file) || /^src\/app\/pages\/(Onboarding|Register)Route/.test(file)
    || /^src\/mocks\/(onboardingState|consentState)/.test(file) || /^src\/mocks\/handlers\/(onboarding|consents|owner|ownership)/.test(file);
  const resolve = (from, spec) => {
    if (!spec.startsWith('.')) return null;
    const base = join(from, '..', spec);
    const target = rel(base);
    return all.find((file) => file === target || file === `${target}.js` || file === `${target}.jsx`) ?? null;
  };
  it('the import graph of those files has no cycle', () => {
    const files = sources.concat(all.filter((file) => file.startsWith('src/mocks/') && !/\.test\./.test(file))).filter(inScope);
    const graph = new Map(files.map((file) => [file, importsOf(file).map((spec) => resolve(join(root, file), spec)).filter(Boolean)]));
    const state = new Map();
    const stack = [];
    const found = [];
    const visit = (file) => {
      state.set(file, 1);
      stack.push(file);
      for (const next of graph.get(file) ?? []) {
        if (state.get(next) === 1) found.push([...stack.slice(stack.indexOf(next)), next].join(' -> '));
        else if (state.get(next) === undefined) visit(next);
      }
      stack.pop();
      state.set(file, 2);
    };
    for (const file of graph.keys()) if (state.get(file) === undefined) visit(file);
    expect(found).toEqual([]);
    expect(files.length).toBeGreaterThan(30);
  });
  it('the data of the onboarding has ONE owner: the server (the hooks read it, the model derives from it; no store holds it)', () => {
    for (const file of sources.filter((name) => name.startsWith('src/features/onboarding/'))) {
      expect(read(file), file).not.toMatch(/useWorkspaceStore|useAuthStore\.setState|zustand|create\(/);
    }
  });
});

