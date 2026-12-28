/** Yang diputuskan saat app dibangun: identitas per profil, alamat server yang wajib benar, dan tiruan Firebase yang ditinggal. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const configure = require('../app.config.js');
const { expo: config } = require('../app.json');
const { build: profiles } = require('../eas.json');
const NAMES = ['NODE_ENV', 'APP_VARIANT', 'EXPO_PUBLIC_BACKEND', 'EXPO_PUBLIC_API_BASE_URL'];

const run = (env) => {
  for (const name of NAMES) delete process.env[name];
  Object.assign(process.env, env);
  return configure({ config });
};
const release = (address, env) => () => run({ NODE_ENV: 'production', ...(address && { EXPO_PUBLIC_API_BASE_URL: address }), ...env });

beforeEach(() => run({}));

test('mode dev dan tes memakai app.json apa adanya, tanpa memeriksa alamat', () => {
  for (const NODE_ENV of ['development', 'test']) {
    assert.deepEqual(run({ NODE_ENV, EXPO_PUBLIC_API_BASE_URL: 'http://10.0.2.2:3000' }), config);
  }
});

test('build rilis berhenti tanpa alamat https yang benar, dan pesannya tidak memuat alamat itu', () => {
  const wrong = [
    undefined, 'http://api.contoh.com', 'api.contoh.com', 'https://', 'https://api.contoh.com/api/v1', 'https://api.contoh.com?x=1',
    'https://nama:rahasia@api.contoh.com', 'https://API.contoh.com', ' https://api.contoh.com',
  ];
  for (const address of wrong) {
    assert.throws(release(address), (error) => /EXPO_PUBLIC_API_BASE_URL/.test(error.message) && !/rahasia/.test(error.message), address);
  }
  for (const address of ['https://api.contoh.com', 'https://api.contoh.com/', 'https://localhost:8443']) {
    assert.deepEqual(release(address)(), config, address);
  }
});

test('nama backend atau varian yang salah ketik menghentikan build', () => {
  assert.throws(release('https://api.contoh.com', { EXPO_PUBLIC_BACKEND: 'fierbase' }), /EXPO_PUBLIC_BACKEND/);
  assert.throws(() => run({ APP_VARIANT: 'tset' }), /APP_VARIANT/);
});

test('tiap profil EAS punya backend dan identitas sendiri; hanya production memakai yang akhir', () => {
  const seen = Object.entries(profiles).map(([name, { env }]) => {
    const { name: label, android } = run({ NODE_ENV: 'production', ...env, EXPO_PUBLIC_API_BASE_URL: 'https://api.contoh.com' });
    return [name, env.EXPO_PUBLIC_BACKEND, label, android.package];
  });
  assert.deepEqual(seen, [
    ['development', undefined, 'BIONS Dev', 'com.passsijo.bions.dev'],
    ['preview', 'api', 'BIONS Test', 'com.passsijo.bions.test'],
    ['preview-firebase', 'firebase', 'BIONS Firebase', 'com.passsijo.bions.firebase'],
    ['production', 'api', config.name, config.android.package],
  ]);
  // `eas build` membacanya sekali tanpa alamat, untuk mencari ID proyek: itu tidak boleh berhenti.
  assert.equal(run({ NODE_ENV: 'development', ...profiles.preview.env }).name, 'BIONS Test');
});

test('hanya build rilis untuk backend BIONS yang meninggalkan tiruan Firebase', () => {
  const { resolveRequest } = require('../metro.config.js').resolver;
  const loaded = (dev, backend, name = '../firebase/backend') => {
    run(backend ? { EXPO_PUBLIC_BACKEND: backend } : {});
    return resolveRequest({ dev, resolveRequest: (_context, found) => found }, name, 'android');
  };
  assert.equal(loaded(false, 'api'), '../firebase/backendOff');
  assert.equal(loaded(false), '../firebase/backendOff');
  assert.equal(loaded(false, 'firebase'), '../firebase/backend');
  assert.equal(loaded(true, 'api'), '../firebase/backend');
  assert.equal(loaded(false, 'api', '../firebase/config'), '../firebase/config');
});

test('penggantinya punya fungsi yang sama dengan aslinya', () => {
  const namesIn = (file) =>
    [...readFileSync(new URL(`../src/firebase/${file}`, import.meta.url), 'utf8').matchAll(/^export (?:const|async function|function) (\w+)/gm)]
      .map(([, name]) => name)
      .sort();
  assert.deepEqual(namesIn('backendOff.js'), namesIn('backend.js'));
});
