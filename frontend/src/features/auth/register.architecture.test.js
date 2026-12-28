// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The boundaries of the registration (Batch 18b): presentation, the public write path, and the transports it must not touch. */
const root = join(import.meta.dirname, '..', '..', '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const rel = (path) => relative(root, path).replaceAll('\\', '/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (file) => strip(readFileSync(join(root, file), 'utf8'));
const importsOf = (file) => [...read(file).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]).sort();
const sources = walk(src).map(rel).filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file) && !file.startsWith('src/mocks/') && !file.startsWith('src/test/'));

const SCREEN = ['RegisterPage.jsx', 'RegisterForm.jsx', 'PasswordChecklist.jsx', 'PasswordField.jsx', 'useRegister.js', 'registerModel.js', 'registrationHandoff.js'].map((name) => `src/features/auth/${name}`);

describe('the screen files', () => {
  it('import no service (except the error text helper), store, router, transport or mock, and start no request', () => {
    for (const file of SCREEN) {
      const imports = importsOf(file);
      expect(imports.filter((i) => /services\/(?!authErrors)|stores\/|react-router|mocks\/|config/.test(i)), file).toEqual([]);
      expect(read(file), file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|useAuthStore|getHttpClient|createHttpClient/);
    }
  });

  it('keep nothing in the browser, start no timer and do not log', () => {
    for (const file of SCREEN) {
      expect(read(file), file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|navigator\.|BroadcastChannel/);
      expect(read(file), file).not.toMatch(/\bset(Timeout|Interval)\s*\(|console\./);
    }
  });

  it('never put a password in an address or in router state, and sign nobody in', () => {
    for (const file of SCREEN) {
      expect(read(file), file).not.toMatch(/navigate\(|useNavigate|location\.search|URLSearchParams|setSession|acceptSignedInSession|markAnonymous|signIn\b/);
    }
    expect(read('src/app/pages/RegisterRoute.jsx')).not.toMatch(/password|accessToken|useAuthStore|setSession/i);
  });

  it('have ONE agreement tick that is never sent, no legal text and no display name (D-01; D-03/D-04 as revised 2026-12-22)', () => {
    const form = read('src/features/auth/RegisterForm.jsx');
    expect(form.match(/type="checkbox"/g)).toHaveLength(1);
    expect(form).toMatch(/submit\(\{ username, email, password \}\)/); // the tick gates the button; it is not part of the request
    expect(read('src/features/auth/RegisterPage.jsx')).not.toMatch(/type="checkbox"|role="checkbox"/);
    for (const file of ['src/features/auth/RegisterForm.jsx', 'src/features/auth/RegisterPage.jsx']) {
      expect(read(file), file).not.toMatch(/role="checkbox"|<fieldset|Nama tampilan|displayName|display_name/);
    }
    for (const file of ['src/features/auth/useRegister.js', 'src/features/auth/registerActions.js', 'src/services/registerApi.js', 'src/utils/registerContract.js']) {
      expect(read(file), file).not.toMatch(/agree|consent|terms/i);
    }
  });

  it('are the only files of the registration: the page is in features/auth and the route in src/app', () => {
    expect(sources.filter((file) => /register/i.test(file.split('/').pop())).sort()).toEqual([
      'src/app/pages/RegisterRoute.jsx',
      'src/features/auth/RegisterForm.jsx',
      'src/features/auth/RegisterPage.jsx',
      'src/features/auth/registerActions.js',
      'src/features/auth/registerModel.js',
      'src/services/registerApi.js',
      'src/utils/registerContract.js',
      'src/features/auth/useRegister.js',
    ].sort());
  });
});

describe('the public write path (D-07)', () => {
  it('the screen reaches the service through ONE door, and only that door imports the setup', () => {
    expect(importsOf('src/features/auth/registerActions.js')).toEqual(['../../services/registrationWriteSetup.js']);
    expect(sources.filter((file) => importsOf(file).some((i) => /registrationWriteSetup/.test(i)))).toEqual(['src/features/auth/registerActions.js']);
    expect(sources.filter((file) => importsOf(file).some((i) => /registerActions/.test(i)))).toEqual(['src/app/pages/RegisterRoute.jsx']);
  });

  it('the setup imports no auth module: a registration can not read or change a session', () => {
    expect(importsOf('src/services/registrationWriteSetup.js')).toEqual(['./httpClient.js', './registerApi.js', './registrationWriteTransport.js']);
  });

  it('the transport imports only the error type and its own allowlist', () => {
    expect(importsOf('src/services/registrationWriteTransport.js')).toEqual(['./appError.js', './registrationWritePolicy.js']);
    expect(importsOf('src/services/registrationWritePolicy.js')).toEqual(['../utils/registerContract.js']);
    expect(importsOf('src/services/registerApi.js')).toEqual(['../utils/registerContract.js', './appError.js']);
  });

  it('no other file knows the registration transport or its allowlist', () => {
    for (const name of ['registrationWriteTransport', 'registrationWritePolicy', 'registerApi']) {
      const importers = sources.filter((file) => importsOf(file).some((i) => i.endsWith(`/${name}.js`)));
      expect(importers.every((file) => file.startsWith('src/services/registr')), `${name}: ${importers.join(', ')}`).toBe(true);
    }
  });

  it('"/auth/register" appears only in the registration allowlist (the mock handler is outside src sources)', () => {
    expect(sources.filter((file) => /['"`]\/auth\/register['"`]/.test(read(file)))).toEqual(['src/services/registerApi.js', 'src/services/registrationWritePolicy.js']);
  });
});

describe('the existing transports are NOT widened', () => {
  it('the non-trading write allowlist is its thirteen operations, none of them a registration', async () => {
    const { WRITE_OPERATIONS } = await import('../../services/accountWritePolicy.js');
    expect(WRITE_OPERATIONS.map((operation) => operation.name).sort()).toEqual(['addWatchlistItem', 'changeNotifications', 'changePassword', 'createWatchlist', 'decideConsent', 'deleteWatchlist', 'markAllNotificationsRead', 'markNotificationRead', 'removeWatchlistItem', 'renameDevice', 'requestStatement', 'revokeDevice', 'savePreferences']);
  });

  it('the order, community, account and auth transports do not mention the registration or the onboarding writes', () => {
    for (const file of ['src/services/orderWritePolicy.js', 'src/services/orderTransport.js', 'src/services/communityWritePolicy.js', 'src/services/communityTransport.js', 'src/services/accountWritePolicy.js', 'src/services/accountWriteTransport.js', 'src/services/authTransport.js']) {
      expect(read(file), file).not.toMatch(/auth\/register|registrationWrite|registerApi/);
    }
    for (const file of ['src/services/accountWritePolicy.js', 'src/services/orderWritePolicy.js', 'src/services/communityWritePolicy.js']) {
      expect(read(file), file).not.toMatch(/\/applications|\/me\/consents|\/risk-assessments/);
    }
  });

  it('the auth boundary tests keep their lists: registration is not among the files that import the auth composition', () => {
    const authImporters = sources.filter((file) => importsOf(file).some((i) => /authServices|authTransportSetup|authApi\.js$/.test(i)));
    expect(authImporters.filter((file) => /regist/i.test(file))).toEqual([]);
  });

  it('nothing in the registration builds an Idempotency-Key or an Authorization header', () => {
    for (const file of [...SCREEN, 'src/services/registrationWriteTransport.js', 'src/services/registrationWritePolicy.js', 'src/services/registerApi.js', 'src/services/registrationWriteSetup.js', 'src/features/auth/registerActions.js']) {
      expect(read(file), file).not.toMatch(/Idempotency|Authorization|Bearer|randomUUID/i);
    }
  });
});

describe('production isolation', () => {
  it('registering enables no trade: no order, funding, run or cancel path in the registration files', () => {
    for (const file of [...SCREEN, 'src/services/registrationWriteTransport.js', 'src/services/registrationWritePolicy.js', 'src/services/registerApi.js']) {
      expect(read(file), file).not.toMatch(/\/orders|\/transfers|\/runs|VITE_ENABLE_ORDER_SUBMISSION|orderWrite|cancel/i);
    }
  });
});
