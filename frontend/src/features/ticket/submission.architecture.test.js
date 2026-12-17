// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Batch 14b: the submission code exists and is TESTED, but it is NOT REACHABLE from the application. These tests prove the reachability from the SOURCE (who imports whom) and the layering. They do not prove, and
 * this batch does not claim, that no mutation could ever be added later: they pin down that none is wired now. The build check (src/mocks/productionIsolation.test.js) covers the bundle.
 */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const read = (p) => readFileSync(join(root, p), 'utf8');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const importsOf = (p) => [...strip(read(p)).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
const all = walk(join(root, 'src')).filter((p) => /\.jsx?$/.test(p)).map(rel);
const app = all.filter((p) => !/\.test\./.test(p) && !p.startsWith('src/test/'));

const SUBMISSION_FILES = ['src/services/orderSubmissionApi.js', 'src/services/orderRecoveryApi.js', 'src/features/ticket/submissionController.js', 'src/features/ticket/submissionModel.js', 'src/features/ticket/submissionContext.js', 'src/utils/idempotencyKey.js', 'src/utils/placeOrderContract.js'];
const CANCELLATION_KEY_USERS = ['src/services/orderCancelApi.js', 'src/services/orderCancelRecoveryApi.js', 'src/features/cancellation/cancelModel.js', 'src/features/cancellation/cancelController.js'];
// Batch 15c: the same shared key generator is used, by name, by the isolated RUN CREATION files (checked in src/features/runCreation/runCreation.architecture.test.js).
const RUN_CREATION_KEY_USERS = ['src/services/runCreationApi.js', 'src/services/runCreationRecoveryApi.js', 'src/features/runCreation/newRunModel.js', 'src/features/runCreation/newRunController.js'];
const SUBMISSION_SERVICES = ['src/services/orderSubmissionApi.js', 'src/services/orderRecoveryApi.js'];
const resolve = (from, spec) => (spec.startsWith('.') ? rel(join(root, from, '..', spec)) : spec);
const importersOf = (file) => app.filter((p) => importsOf(p).some((spec) => resolve(p, spec).replace(/\.jsx?$/, '') === file.replace(/\.jsx?$/, '')));

describe('Batch 14b: nothing in the application can reach a submission', () => {
  it('no application file imports the submission or recovery services, the controller or the context', () => {
    for (const file of [...SUBMISSION_SERVICES, 'src/features/ticket/submissionController.js', 'src/features/ticket/submissionContext.js']) expect(importersOf(file), file).toEqual([]);
  });
  it('the only application files that import the submission model are the controller; the key and request utilities are imported only by the submission files', () => {
    expect(importersOf('src/features/ticket/submissionModel.js')).toEqual(['src/features/ticket/submissionController.js']);
    for (const util of ['src/utils/idempotencyKey.js', 'src/utils/placeOrderContract.js']) {
      // Batch 15b: the key generator is shared (one secure source, not duplicated) by the isolated CANCELLATION files, which are pinned by name and checked in src/features/cancellation/cancel.architecture.test.js. The request utility stays the submission's alone.
      const allowed = util === 'src/utils/idempotencyKey.js' ? [...SUBMISSION_FILES, ...CANCELLATION_KEY_USERS, ...RUN_CREATION_KEY_USERS] : SUBMISSION_FILES;
      for (const importer of importersOf(util)) expect(allowed, `${importer} imports ${util}`).toContain(importer);
    }
  });
  it('the app transport getters never hand out a write: readTransport.js stays GET-only and nothing in authServices wires a submission', () => {
    const readTransport = strip(read('src/services/readTransport.js'));
    expect(readTransport).not.toMatch(/\.(post|put|patch|delete)\s*\(|orderSubmission|submission/i);
    expect(strip(read('src/services/authServices.js'))).not.toMatch(/orderSubmission|submission/i);
  });
  it('no ticket, review or route file names a submission, a key or a POST: Review and Submit are still the 13c/13d components', () => {
    for (const file of app.filter((p) => /^src\/(features\/ticket\/(OrderTicket|OrderReviewDialog|ReviewSummary|useOrderTicket|reviewModel|ticketModel)|app\/)/.test(p))) {
      expect(strip(read(file)), file).not.toMatch(/orderSubmission|orderRecovery|submissionController|submissionModel|submissionContext|Idempotency|randomUUID|placeOrder|recover\(/);
    }
    expect(read('src/features/ticket/OrderReviewDialog.jsx')).toMatch(/<Button disabled aria-describedby=\{`\$\{id\}-send-reason`\}>/); // the send button is still disabled
  });
  it('there is no route, endpoint constant or global that exposes a generic mutation', () => {
    expect(strip(read('src/app/routes.jsx'))).not.toMatch(/submit|submission|placeOrder|orders\/new/i);
    expect(strip(read('src/services/orderSubmissionApi.js')).match(/\.post\(/g)).toHaveLength(1);
    expect(strip(read('src/services/orderRecoveryApi.js'))).not.toMatch(/\.(post|put|patch|delete)\(|\.request\(/); // the recovery service only reads
    expect(strip(read('src/services/orderSubmissionApi.js')).match(/['"`]\/orders['"`]/g)).toHaveLength(1);
    expect(strip(read('src/services/orderSubmissionApi.js'))).not.toMatch(/\.(put|patch|delete)\(|\/cancel|\/requests|window\.|globalThis\./);
  });
  it('the submission files import no router, store, storage, auth service or the read transport', () => {
    for (const file of SUBMISSION_FILES) {
      const text = strip(read(file));
      expect(text, file).not.toMatch(/localStorage|sessionStorage|document\.cookie|react-router|useAuthStore|useWorkspaceStore|authServices|readTransport|\bfetch\s*\(|Math\.random|Date\.now|new Date\(/);
      for (const spec of importsOf(file)) expect(spec, file).not.toMatch(/react-router|stores\/|authServices|readTransport|authRefreshSetup|authTransportSetup/);
    }
  });
});

describe('Batch 14c: the result panel and the recovery service', () => {
  it('the result panel draws what it is given: no request, no store, no router, no session, no clock, no key, no storage, no arithmetic on money', () => {
    const text = strip(read('src/features/ticket/SubmissionResultPanel.jsx'));
    expect(text).not.toMatch(/\bfetch\s*\(|useAuthStore|useWorkspaceStore|useReadResource|react-router|navigate|localStorage|sessionStorage|document\.cookie|\bset(?:Timeout|Interval)\b|useEffect\b|Date\.now|new Date|randomUUID|services\/|stores\/|hooks\//);
    expect(text).not.toMatch(/BigInt|parseFloat|parseInt|Number\(|\*\s*\d|toFixed|\bMath\./);
    for (const spec of importsOf('src/features/ticket/SubmissionResultPanel.jsx')) expect(spec).toMatch(/^(react|\.\.\/\.\.\/components\/index\.js|\.\.\/orders\/orderStatus\.js|\.\/TicketRow\.jsx)$/);
  });
  it('the result panel and its fixture are reached only through the development preview, which only the route (behind the build-time gate) imports', () => {
    expect(importersOf('src/features/ticket/SubmissionResultPanel.jsx')).toEqual(['src/features/ticket/SubmissionResultPreview.jsx']);
    expect(importersOf('src/features/ticket/resultFixture.js')).toEqual(['src/features/ticket/SubmissionResultPreview.jsx']);
    expect(importersOf('src/features/ticket/SubmissionResultPreview.jsx')).toEqual(['src/app/pages/StockDetailRoute.jsx']);
    expect(strip(read('src/app/pages/StockDetailRoute.jsx'))).toMatch(/const ResultPreview = import\.meta\.env\.DEV && \(import\.meta\.env\.VITE_API_MODE === 'mock' \|\| !import\.meta\.env\.VITE_API_MODE\)/);
  });
  it('the result panel says nothing of execution, settlement, certain reservation or failure of an order that is not known to have failed', () => {
    const text = strip(read('src/features/ticket/SubmissionResultPanel.jsx'));
    expect(text).not.toMatch(/berhasil dieksekusi|sudah terisi|pasti sudah ditahan|transaksi gagal|Order gagal|Pengiriman gagal/i);
    expect(text).toMatch(/Status pengiriman order belum dapat dipastikan\./);
    expect(text).toMatch(/Order diterima untuk diproses\./);
  });
  it('the recovery service has no key, no loop, no timer, no list search and names only the two reads of the contract', () => {
    const text = strip(read('src/services/orderRecoveryApi.js'));
    expect(text).not.toMatch(/newIdempotencyKey|randomUUID|while\s*\(|for\s*\(|setTimeout|listOrders|Math\.random|localStorage|sessionStorage/);
    expect(text.match(/\.get\(/g)).toHaveLength(2); // the generation-pinning wrapper and the one direct read (the receipt); the order read goes through orderApi.getOrder
    expect(text.match(/\/requests\//g)).toHaveLength(1);
    expect(text).toMatch(/operation: 'PLACE_ORDER'/);
  });
});

describe('Batch 14b: layering and what each file does not do', () => {
  it('only the service sends: the model, the controller and the utilities have no HTTP, no timer and no storage', () => {
    for (const file of SUBMISSION_FILES.filter((p) => !SUBMISSION_SERVICES.includes(p))) {
      expect(strip(read(file)), file).not.toMatch(/httpClient|authTransport|readTransport|createHttpClient|\.post\(|\bfetch\s*\(|setTimeout|setInterval|AbortController/);
    }
  });
  it('the model is pure: it imports only the error type and utilities, and no React', () => {
    for (const spec of importsOf('src/features/ticket/submissionModel.js')) expect(spec).toMatch(/^\.\.\/\.\.\/(services\/appError|utils\/)/);
    expect(strip(read('src/features/ticket/submissionModel.js'))).not.toMatch(/from 'react'|useState|useEffect/);
  });
  it('the controller never aborts, retries, loops or persists: no AbortController, no retry loop, no cancel', () => {
    const text = strip(read('src/features/ticket/submissionController.js'));
    expect(text).not.toMatch(/AbortController|\.abort\(|while\s*\(|for\s*\(\s*let [a-z]+ = 0|setTimeout|cancel\(|localStorage|sessionStorage|\bfetch\s*\(/i);
    expect(text.match(/api\.placeOrder\(/g)).toHaveLength(1); // one send, in one place: submit and retry both go through send()
    expect(text.match(/newKey\(\)/g)).toHaveLength(1); // one place makes a key: a NEW intent (submit). retry() and recover() never make one
    expect(text.match(/recovery\.getReceipt\(/g)).toHaveLength(1);
    expect(text).not.toMatch(/recovery\.[a-z]+\([^)]*\)[^;]*\bplaceOrder/);
    const recover = text.slice(text.indexOf('async recover()'), text.indexOf('function refusalFor'));
    expect(recover).not.toMatch(/placeOrder|newKey|send\(|createAttempt/); // a recovery never sends an order, never makes a key, never makes an attempt
    const retry = text.slice(text.indexOf('async retry()'), text.indexOf('async recover()'));
    expect(retry).not.toMatch(/newKey|createAttempt/);
  });
  it('the service never retries, loops, or makes a key', () => {
    const text = strip(read('src/services/orderSubmissionApi.js'));
    expect(text).not.toMatch(/retry|while\s*\(|for\s*\(|newIdempotencyKey|randomUUID|setTimeout/i);
    expect(text).toMatch(/replay: 'never'/);
  });
  it('the test mock of POST /orders lives under src/test and is imported only by tests', () => {
    expect(app.filter((p) => importsOf(p).some((spec) => /test\/submissionMock/.test(spec)))).toEqual([]);
    expect(app.some((p) => p.startsWith('src/mocks/') && /POST|http\.post/.test(strip(read(p))) && /orders/.test(strip(read(p))) && !/auth/.test(p))).toBe(false);
  });
});
