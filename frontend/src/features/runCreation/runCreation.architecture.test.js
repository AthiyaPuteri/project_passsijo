// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Batch 15c: the "Mulai run baru" code exists and is TESTED, but it is NOT REACHABLE from the application. These tests prove the reachability from the SOURCE (who imports whom) and the layering. They do not prove, and this batch does not claim, that no run
 * creation could ever be wired later: they pin down that none is wired now. The build check (src/mocks/productionIsolation.test.js) covers the bundle, and the two are kept apart on purpose: source evidence here, bundle evidence there.
 */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
/** Each file is read and searched once: these rules look at every source file many times. */
const once = (work, known = new Map()) => (p) => known.get(p) ?? known.set(p, work(p)).get(p);
const read = once((p) => readFileSync(join(root, p), 'utf8'));
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const importsOf = once((p) => [...strip(read(p)).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]));
const all = walk(join(root, 'src')).filter((p) => /\.jsx?$/.test(p)).map(rel);
const app = all.filter((p) => !/\.test\./.test(p) && !p.startsWith('src/test/'));
const resolve = (from, spec) => (spec.startsWith('.') ? rel(join(root, from, '..', spec)) : spec);
const importersOf = (file) => app.filter((p) => importsOf(p).some((spec) => resolve(p, spec).replace(/\.jsx?$/, '') === file.replace(/\.jsx?$/, '')));

const FEATURE = 'src/features/runCreation';
const SERVICES = ['src/services/runCreationApi.js', 'src/services/runCreationRecoveryApi.js'];
const CONTRACT = 'src/utils/newRunContract.js';
const LOGIC = [`${FEATURE}/newRunModel.js`, `${FEATURE}/newRunController.js`, `${FEATURE}/newRunContext.js`, `${FEATURE}/runSync.js`];
const PRESENTATION = [`${FEATURE}/NewRunDialog.jsx`, `${FEATURE}/NewRunResultPanel.jsx`];
const PREVIEW = [`${FEATURE}/NewRunPreview.jsx`, `${FEATURE}/newRunFixture.js`];
const RUN_FILES = [...SERVICES, CONTRACT, ...LOGIC, ...PRESENTATION, ...PREVIEW];

describe('Batch 15c: the run-creation files are exactly these, and nothing else was added to the application', () => {
  it('the feature folder holds the logic, the two organisms and the preview, and nothing else; the shared additions are the DetailRow molecule (15c), the InlineNotice molecule (17b) and the motion molecules Reveal and Skeleton', () => {
    // Reveal and Skeleton belong to the motion work (6bf5f09), not to the run creation.
    expect(app.filter((p) => p.startsWith(`${FEATURE}/`)).sort()).toEqual([...LOGIC, ...PRESENTATION, ...PREVIEW].sort());
    expect(app.filter((p) => p.startsWith('src/components/molecules/')).map((p) => p.split('/').pop()).sort()).toEqual(['DetailRow.jsx', 'FormField.jsx', 'InlineNotice.jsx', 'ModeSwitch.jsx', 'QuoteSummary.jsx', 'Reveal.jsx', 'SearchBar.jsx', 'Skeleton.jsx', 'index.js']);
  });

  it('no application file outside the run-creation files names the services, the controller, the context, the model or the synchronization', () => {
    for (const file of [...SERVICES, `${FEATURE}/newRunController.js`, `${FEATURE}/newRunContext.js`]) expect(importersOf(file), file).toEqual([]);
    expect(importersOf(`${FEATURE}/newRunModel.js`)).toEqual([`${FEATURE}/newRunController.js`]);
    expect(importersOf(CONTRACT).sort()).toEqual([`${FEATURE}/newRunController.js`, `${FEATURE}/newRunModel.js`, ...SERVICES].sort());
    expect(importersOf(`${FEATURE}/runSync.js`)).toEqual([`${FEATURE}/newRunController.js`]); // only the isolated controller plans; nothing APPLIES a plan in the application (`applyRunSyncPlan` has no importer at all)
    expect(app.filter((p) => /applyRunSyncPlan/.test(strip(read(p))) && p !== `${FEATURE}/runSync.js`)).toEqual([]);
  });

  it('the organisms and the fixture are reached only through the development preview, which only the route (behind the build-time gate) imports', () => {
    for (const file of PRESENTATION) expect(importersOf(file), file).toEqual([`${FEATURE}/NewRunPreview.jsx`]);
    expect(importersOf(`${FEATURE}/newRunFixture.js`)).toEqual([`${FEATURE}/NewRunPreview.jsx`]);
    expect(importersOf(`${FEATURE}/NewRunPreview.jsx`)).toEqual(['src/app/pages/StockDetailRoute.jsx']);
    expect(strip(read('src/app/pages/StockDetailRoute.jsx'))).toMatch(/const RunPreview = import\.meta\.env\.DEV && \(import\.meta\.env\.VITE_API_MODE === 'mock' \|\| !import\.meta\.env\.VITE_API_MODE\)/);
  });

  it('the portfolio is unchanged and "Mulai run baru" is still the disabled DeferredAction with its reason: nothing in the portfolio or its route knows the run creation', () => {
    const card = read('src/features/portfolio/RunCard.jsx');
    expect(card).toMatch(/<DeferredAction reason="Memulai run baru belum tersedia\.">|<DeferredAction reason="Memulai run baru belum tersedia\." className="w-full">Mulai run baru<\/DeferredAction>/);
    expect(strip(card)).not.toMatch(/onClick|runCreation|newRun|NewRun|createRun/);
    for (const file of app.filter((p) => p.startsWith('src/features/portfolio/') || /^src\/app\/pages\/PortfolioRoute/.test(p))) {
      expect(strip(read(file)), file).not.toMatch(/features\/runCreation|runCreation(Recovery)?Api|newRunController|newRunContract|NewRunDialog|NewRunResultPanel|runSync/);
    }
    expect(read('src/features/portfolio/DeferredAction.jsx')).toMatch(/disabled/);
  });

  it('no route, layout, store or app file exposes a run creation: the only app file that names it is the gated preview host', () => {
    expect(strip(read('src/app/routes.jsx'))).not.toMatch(/mulai run|run baru|newRun|\/runs/i);
    const naming = app.filter((p) => !p.startsWith(`${FEATURE}/`) && !SERVICES.includes(p) && p !== CONTRACT && /features\/runCreation|runCreation(Recovery)?Api|newRunController|newRunContract|NewRunPreview/.test(strip(read(p))));
    expect(naming).toEqual(['src/app/pages/StockDetailRoute.jsx']);
    expect(strip(read('src/app/pages/StockDetailRoute.jsx'))).not.toMatch(/newRunController|runCreation(Recovery)?Api|createRun\(|applyRunSyncPlan|planActiveRunSync/);
    expect(strip(read('src/stores/useWorkspaceStore.js'))).not.toMatch(/runSync|newRun|createRun/);
  });

  it('the application transport getters never hand out a write: readTransport.js stays GET-only and nothing in authServices wires a run creation', () => {
    for (const file of ['src/services/readTransport.js', 'src/services/authServices.js', 'src/services/authTransportSetup.js']) {
      expect(strip(read(file)), file).not.toMatch(/runCreation|createRun|newRunContract|RESET_RUN|\/runs/);
    }
    expect(strip(read('src/services/readTransport.js'))).not.toMatch(/\.(post|put|patch|delete)\s*\(/);
  });

  it('the normal mock API has no new-run handler: the isolated mock is in src/test and no application or mock-layer file imports it', () => {
    for (const file of all.filter((p) => p.startsWith('src/mocks/') && !/\.test\./.test(p))) expect(strip(read(file)), file).not.toMatch(/accounts\/:accountId\/runs|newRunMock|RESET_RUN|RUN_RESET_BLOCKED/);
    expect(app.filter((p) => importsOf(p).some((spec) => /newRunMock/.test(spec)))).toEqual([]);
  });
});

describe('Batch 15c: layering of the run-creation files', () => {
  it('exactly ONE POST exists in the run-creation code, in runCreationApi.js; the recovery service reads only', () => {
    expect(strip(read('src/services/runCreationApi.js')).match(/\.post\(/g)).toHaveLength(1);
    expect(strip(read('src/services/runCreationApi.js'))).not.toMatch(/\.(put|patch|delete|get)\(|\/requests|window\.|globalThis\./);
    expect(strip(read('src/services/runCreationRecoveryApi.js'))).not.toMatch(/\.(post|put|patch|delete)\(|\.request\(/);
    expect(strip(read('src/services/runCreationRecoveryApi.js')).match(/[`'"]\/requests\//g)).toHaveLength(1);
    // the path of the new run is written in ONE place (the contract utility); the account read goes through the existing portfolio service
    expect(all.filter((p) => !/\.test\./.test(p) && !p.startsWith('src/test/') && /\/runs[`'"\s}]|\/runs$/.test(strip(read(p)))).sort()).toEqual([CONTRACT]);
  });

  it('the older services still know no run creation: portfolioApi, dashboardApi and the order services are untouched', () => {
    for (const file of ['src/services/portfolioApi.js', 'src/services/dashboardApi.js', 'src/services/orderApi.js', 'src/services/orderSubmissionApi.js', 'src/services/orderRecoveryApi.js', 'src/services/orderCancelApi.js', 'src/services/orderCancelRecoveryApi.js']) {
      expect(strip(read(file)), file).not.toMatch(/RESET_RUN|createRun|newRunContract|runCreation/);
    }
  });

  it('no run-creation file imports a router, a store, storage, an auth service, the read transport, the HTTP client directly or the mock layer, and none reads a clock or random', () => {
    for (const file of RUN_FILES) {
      const text = strip(read(file));
      expect(text, file).not.toMatch(/localStorage|sessionStorage|document\.cookie|react-router|useAuthStore|useWorkspaceStore|authServices|readTransport|\bfetch\s*\(|Math\.random|Date\.now|new Date\(|performance\.now/);
      expect(text, file).not.toMatch(/\bset(?:Timeout|Interval)\b|requestAnimationFrame|navigator\.locks|BroadcastChannel/);
      for (const spec of importsOf(file)) expect(spec, file).not.toMatch(/react-router|stores\/|authServices|readTransport|authRefreshSetup|authTransportSetup|mocks\/|\/test\/|httpClient|authTransport\b/);
    }
  });

  it('the key is made only by the shared secure generator, and only the controller asks for one; the transports and the model never make a key', () => {
    expect(importersOf('src/utils/idempotencyKey.js').filter((p) => /runCreation|newRun/.test(p)).sort()).toEqual([`${FEATURE}/newRunController.js`, `${FEATURE}/newRunModel.js`, ...SERVICES].sort());
    for (const file of [`${FEATURE}/newRunModel.js`, ...SERVICES]) expect(strip(read(file)), file).not.toMatch(/newIdempotencyKey|randomUUID|crypto/);
    expect(strip(read(`${FEATURE}/newRunController.js`))).toMatch(/newKey = newIdempotencyKey/);
    expect(strip(read(`${FEATURE}/newRunController.js`)).match(/newKey\(\)/g)).toHaveLength(1); // one key per confirmed intent, at one place
  });

  it('the services own the endpoints; the model, the controller and the synchronization write no path; no run-creation file imports a submission, cancellation or ticket file (feature-private code is not shared across features)', () => {
    for (const file of [...LOGIC, ...PRESENTATION, ...PREVIEW]) {
      for (const spec of importsOf(file)) expect(resolve(file, spec), file).not.toMatch(/submission|orderRecoveryApi|placeOrderContract|orderCancel|cancelOrderContract|features\/ticket|features\/cancellation|features\/orders\/(?!orderStatus|orderFormat)/);
    }
    for (const file of [`${FEATURE}/newRunModel.js`, `${FEATURE}/newRunController.js`, `${FEATURE}/runSync.js`]) expect(strip(read(file)), file).not.toMatch(/['"`]\/(orders|requests|accounts)/);
  });

  it('the synchronization imports nothing at all (it is given the workspace), and the pure files know nothing of React or the browser', () => {
    expect(importsOf(`${FEATURE}/runSync.js`)).toEqual([]);
    for (const file of [...LOGIC, CONTRACT]) {
      for (const spec of importsOf(file)) expect(spec, file).not.toMatch(/^react|react-dom|testing-library/);
      expect(strip(read(file)), file).not.toMatch(/\bwindow\b|\bdocument\b|\bnavigator\b/);
    }
  });

  it('the organisms draw what they are given: no request, no store, no router, no session, no clock, no key, no storage, no arithmetic on money, and no service or hook import', () => {
    for (const file of PRESENTATION) {
      const text = strip(read(file));
      expect(text, file).not.toMatch(/\bfetch\s*\(|useAuthStore|useWorkspaceStore|useReadResource|react-router|navigate|localStorage|sessionStorage|document\.cookie|\bset(?:Timeout|Interval)\b|Date\.now|new Date|randomUUID|Math\.random/);
      expect(text, file).not.toMatch(/BigInt|parseFloat|parseInt|\bNumber\(|toFixed|\bMath\.|toLocaleString|Intl\./);
      for (const spec of importsOf(file)) expect(spec, file).toMatch(/^(react|react-dom|\.\.\/\.\.\/components\/index\.js)$/);
    }
  });

  it('shared atoms and molecules are reused, not copied: buttons, money, time and the labelled row come from components/', () => {
    for (const file of PRESENTATION) {
      expect(read(file), file).toMatch(/from '\.\.\/\.\.\/components\/index\.js'/);
      expect(read(file), file).toMatch(/DetailRow/);
      expect(strip(read(file)), file).not.toMatch(/(?:function|const)\s+(Button|DetailRow|MoneyText|Timestamp|StatusBadge)\b/);
    }
    expect(read(`${FEATURE}/NewRunResultPanel.jsx`)).toMatch(/MoneyText/);
    expect(read(`${FEATURE}/NewRunResultPanel.jsx`)).toMatch(/Timestamp/);
  });

  it('the presentation never says a run, its orders or its history are deleted, or invents a figure: no deletion words, no "Rp" amount, no released funds, no fee', () => {
    for (const file of [...PRESENTATION, `${FEATURE}/newRunFixture.js`]) {
      const text = strip(read(file)).replace(/'[^']*bukan[^']*'/g, '');
      expect(text, file).not.toMatch(/menghapus|dihapus|hapus semua|reset seluruh|Rp\s?\d|dikembalikan|dilepas|refund|biaya reset/i);
    }
    expect(strip(read(`${FEATURE}/NewRunDialog.jsx`))).not.toMatch(/\bhapus/i);
  });
});

describe('Batch 15c: the auth lifecycle, the workspace store and the shared code were not changed', () => {
  it('the shared files this batch must not change do not mention the run creation', () => {
    for (const file of ['src/services/authTransport.js', 'src/services/httpClient.js', 'src/services/errorNormalizer.js', 'src/services/readTransport.js', 'src/stores/useAuthStore.js', 'src/stores/useWorkspaceStore.js', 'src/hooks/requestContext.js', 'src/hooks/useReadResource.js', 'src/hooks/syncWorkspaceAccounts.js', 'src/utils/portfolioContract.js']) {
      expect(strip(read(file)), file).not.toMatch(/newRunController|newRunContract|runCreation|newRunContext|runSync|RESET_RUN/);
    }
  });

  it('the shared error normalizer still drops the entries of RUN_RESET_BLOCKED (the reason the blockers are not shown): it was not changed to read them', () => {
    expect(strip(read('src/services/errorNormalizer.js'))).toMatch(/const hasContent = fieldError\.field \|\| fieldError\.issue \|\| fieldError\.message;/);
    expect(strip(read('src/services/errorNormalizer.js'))).not.toMatch(/blocker/i);
  });
});
