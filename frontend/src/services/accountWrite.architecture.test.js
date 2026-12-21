// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Batch 17a: the boundaries of the non-trading write transport (decision K2). Source scanning, like the other architecture tests. */
const root = join(import.meta.dirname, '..', '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (file) => strip(readFileSync(join(root, file), 'utf8'));
const importsOf = (file) => [...read(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
const sources = walk(src).map(rel).filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file) && !file.startsWith('src/mocks/') && !file.startsWith('src/test/'));
const WRITE_FILES = ['src/services/accountWritePolicy.js', 'src/services/accountWriteTransport.js', 'src/services/accountWriteApi.js', 'src/services/accountWriteSetup.js', 'src/services/deviceApi.js', 'src/utils/deviceContract.js'];

describe('Batch 17a boundaries (non-trading writes)', () => {
  it('only accountWriteSetup.js composes the write API; since Batch 17b ONE hook of the watchlist feature (useWatchlistWrites.js) since Batch 17c ONE hook of the notification feature (useNotificationWrites.js) and since Batch 17d ONE hook of the settings feature (useDeviceManagement.js) import it, and nothing else in the application', () => {
    expect(sources.filter((file) => importsOf(file).some((i) => /accountWriteSetup/.test(i))).sort()).toEqual(['src/features/notifications/useNotificationWrites.js', 'src/features/settings/useDeviceManagement.js', 'src/features/watchlists/useWatchlistWrites.js']);
    expect(sources.filter((file) => importsOf(file).some((i) => /accountWrite(Api|Transport|Policy)/.test(i)) && file !== 'src/services/accountWriteSetup.js' && !/^src\/services\/accountWrite/.test(file))).toEqual([]);
  });

  it('the pure files import only the error helpers and the contract helpers: no store, no HTTP client, no auth service, no read transport', () => {
    expect(importsOf('src/services/accountWritePolicy.js')).toEqual(['../utils/identifiers.js']);
    expect(importsOf('src/services/accountWriteTransport.js').sort()).toEqual(['./accountWritePolicy.js', './appError.js']);
    expect(importsOf('src/services/accountWriteApi.js').sort()).toEqual(['../utils/deviceContract.js', './appError.js']);
    expect(importsOf('src/services/deviceApi.js').sort()).toEqual(['../utils/deviceContract.js', './appError.js']);
    expect(importsOf('src/utils/deviceContract.js')).toEqual(['./identifiers.js']);
  });

  it('the setup meets the app auth transport, the read transport and the store (read only: getState, no action); authTransportSetup.js stays reserved', () => {
    expect(importsOf('src/services/accountWriteSetup.js').sort()).toEqual(['../stores/useAuthStore.js', './accountWriteApi.js', './accountWriteTransport.js', './authServices.js', './deviceApi.js', './readTransport.js']);
    expect(read('src/services/accountWriteSetup.js')).toMatch(/useAuthStore\.getState\(\)/);
    expect(read('src/services/accountWriteSetup.js')).not.toMatch(/setState|\.(setSession|clearSession|markAnonymous|markUnavailable|acceptRefreshedToken)\b/);
  });

  it('nothing here keeps a token, uses storage, a timer, window, the console, an Idempotency-Key, a header or a retry', () => {
    for (const file of WRITE_FILES) {
      const text = read(file);
      expect(text, file).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|window|globalThis|console\.|setTimeout|setInterval|navigator|BroadcastChannel|Idempotency|idempotency|Authorization|headers/);
      if (file !== 'src/services/accountWriteSetup.js') expect(text, file).not.toMatch(/useAuthStore|getState\(/);
      expect(text, file).not.toMatch(/refreshCoordinator|import\s*\(/);
      expect(text.replace(/\bcreateDefaultWatchlist\b/g, ''), file).not.toMatch(/\bretry\b|\.replay\(|randomUUID|crypto/i);
    }
  });

  it('the transport sends every write with replay never and bearer, and calls only the transport verbs post and delete', () => {
    const text = read('src/services/accountWriteTransport.js');
    expect(text).toMatch(/auth: 'bearer', replay: 'never', generation/);
    expect(text.match(/transport\.(get|put|patch|request)\b/g)).toBeNull();
  });

  it('the allowlist names no trading, run, funding or authentication path, and no PUT or PATCH', () => {
    const text = read('src/services/accountWritePolicy.js');
    expect(text).not.toMatch(/\/orders|\/runs|\/cancel|\/funding|\/transfers|\/auth\b|\/paper|\/statements|\/preferences|\/consents|push-registration/);
    expect(text).not.toMatch(/method: '(PUT|PATCH)'/);
    expect([...text.matchAll(/method: '([A-Z]+)'/g)].map((m) => m[1]).every((m) => m === 'POST' || m === 'DELETE')).toBe(true);
  });

  it('the read transport was not widened: it still offers get only and does not know the write files', () => {
    const text = read('src/services/readTransport.js');
    expect(text).toMatch(/Object\.freeze\(\{ get: /);
    expect(text).not.toMatch(/accountWrite|\bpost\b|\bput\b|\bpatch\b|\bdelete\b/);
  });

  it('no presentation, page, route or other hook reaches the write files, the device service or the test mock (the one hook above is the only way in)', () => {
    for (const file of sources.filter((f) => /^src\/(components|features|hooks|app)\//.test(f) && f !== 'src/features/watchlists/useWatchlistWrites.js' && f !== 'src/features/notifications/useNotificationWrites.js' && f !== 'src/features/settings/useDeviceManagement.js')) {
      // Batch 17d: settingsModel.js may import the PURE device rule (utils/deviceContract.js: no network, no write) to say which device can be removed; it may not reach the write files or the device service
      const pattern = file === 'src/features/settings/settingsModel.js' ? /accountWrite|deviceApi/ : /accountWrite|deviceApi|deviceContract/;
      expect(importsOf(file).filter((i) => pattern.test(i)), file).toEqual([]);
    }
    for (const file of sources) expect(importsOf(file).filter((i) => /test\/accountWriteMock/.test(i)), file).toEqual([]);
  });

  it('no dependency was added and the test mock is not part of the app (src/test only)', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['react', 'react-dom', 'react-router', 'zustand']);
    expect(walk(src).map(rel).filter((file) => /accountWriteMock/.test(file))).toEqual(['src/test/accountWriteMock.js']);
  });
});
