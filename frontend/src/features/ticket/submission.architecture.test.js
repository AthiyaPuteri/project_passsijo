// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The submission code (Batch 14b/14c) and how the application reaches it since Batch 14e: ONE chain, ticket -> useOrderSubmission -> controller + orderTransport -> services. These tests pin down that chain and its layers
 * from the SOURCE (who imports whom).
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

const SUBMISSION_FILES = ['src/services/orderSubmissionApi.js', 'src/services/orderRecoveryApi.js', 'src/features/ticket/submissionController.js', 'src/features/ticket/submissionModel.js', 'src/features/ticket/submissionContext.js', 'src/utils/idempotencyKey.js', 'src/utils/placeOrderContract.js'];
const CANCELLATION_KEY_USERS = ['src/services/orderCancelApi.js', 'src/services/orderCancelRecoveryApi.js', 'src/features/cancellation/cancelModel.js', 'src/features/cancellation/cancelController.js'];
// Batch 15c: the same shared key generator is used, by name, by the isolated RUN CREATION files (checked in src/features/runCreation/runCreation.architecture.test.js).
const RUN_CREATION_KEY_USERS = ['src/services/runCreationApi.js', 'src/services/runCreationRecoveryApi.js', 'src/features/runCreation/newRunModel.js', 'src/features/runCreation/newRunController.js'];
// The virtual funds ("Tambah dana" / "Tarik dana"): its service, its hook that makes the key of its intent, and its contract check.
const TRANSFER_KEY_USERS = ['src/services/transferApi.js', 'src/features/funding/useTransfer.js'];
const SUBMISSION_SERVICES = ['src/services/orderSubmissionApi.js', 'src/services/orderRecoveryApi.js'];
const resolve = (from, spec) => (spec.startsWith('.') ? rel(join(root, from, '..', spec)) : spec);
const importersOf = (file) => app.filter((p) => importsOf(p).some((spec) => resolve(p, spec).replace(/\.jsx?$/, '') === file.replace(/\.jsx?$/, '')));

describe('one way to send an order', () => {
  it('the services are reached through orderTransport.js only; the controller, the context and the transport through the hook only; the hook through the ticket hook only', () => {
    for (const file of SUBMISSION_SERVICES) expect(importersOf(file), file).toEqual(['src/services/orderTransport.js']);
    for (const file of ['src/features/ticket/submissionController.js', 'src/features/ticket/submissionContext.js']) expect(importersOf(file), file).toEqual(['src/features/ticket/useOrderSubmission.js']);
    // the note of what has no answer yet: of an order, and (under its own name) of a virtual top-up or withdrawal
    expect(importersOf('src/services/unresolvedOrderStore.js').sort()).toEqual(['src/features/funding/useTransfer.js', 'src/features/ticket/useOrderSubmission.js']);
    // the transport also builds the three other customer money writes; each is reached through its own hook (cancel.architecture.test.js, runCreation.architecture.test.js, and the funding hook)
    expect(importersOf('src/services/orderTransport.js').sort()).toEqual(['src/features/cancellation/useOrderCancel.js', 'src/features/funding/useTransfer.js', 'src/features/runCreation/useNewRun.js', 'src/features/ticket/useOrderSubmission.js']);
    expect(importersOf('src/features/ticket/useOrderSubmission.js')).toEqual(['src/features/ticket/useOrderTicket.js']);
    expect(importersOf('src/features/ticket/submissionModel.js').sort()).toEqual(['src/features/ticket/submissionController.js', 'src/features/ticket/useOrderSubmission.js']);
  });
  it('the key of an order is made by its controller only; the request is built by the ticket hook', () => {
    // The controllers of cancelling and of a new run make the key of their own request; each is reached through its own hook (cancel.architecture.test.js, runCreation.architecture.test.js).
    const makers = app.filter((p) => p !== 'src/utils/idempotencyKey.js' && /newIdempotencyKey/.test(strip(read(p))));
    expect(makers.sort()).toEqual(['src/features/cancellation/cancelController.js', 'src/features/funding/useTransfer.js', 'src/features/runCreation/newRunController.js', 'src/features/ticket/submissionController.js']);
    expect(app.filter((p) => p !== 'src/utils/placeOrderContract.js' && /buildPlaceOrderRequest/.test(strip(read(p))))).toEqual(['src/features/ticket/useOrderTicket.js']);
  });
  it('the key utility is used by the files that send, recover or remember a request with a key, and by nothing else', () => {
    const submission = ['src/services/orderSubmissionApi.js', 'src/services/orderWritePolicy.js', 'src/services/orderRecoveryApi.js', 'src/services/unresolvedOrderStore.js', 'src/features/ticket/submissionController.js', 'src/features/ticket/submissionModel.js'];
    expect(importersOf('src/utils/idempotencyKey.js').sort()).toEqual([...submission, ...CANCELLATION_KEY_USERS, ...RUN_CREATION_KEY_USERS, ...TRANSFER_KEY_USERS].sort());
  });
  it('orderTransport.js hands out a POST for the submission service and reads for the recovery, and nothing more', () => {
    const text = strip(read('src/services/orderTransport.js'));
    // Batch 17b-PM: the POST is wrapped by orderWritePolicy.js (one path, a mandatory generation, no other option, nothing while submission is switched off); no other verb or transport call is handed out.
    expect(text).toMatch(/createOrderSubmissionApi\(Object\.freeze\(\{ post: guardOrderPost\(getAuthTransport\(\)\.post, \{ isEnabled: isOrderSubmissionEnabled \}\) \}\)\)/);
    expect(text).toMatch(/createOrderRecoveryApi\(getReadTransport\(\)\)/);
    expect(text).not.toMatch(/\.(put|patch|delete|request|get)\b/);
  });
  it('the app transport getters never hand out a write: readTransport.js stays GET-only and nothing in authServices wires a submission', () => {
    const readTransport = strip(read('src/services/readTransport.js'));
    expect(readTransport).not.toMatch(/\.(post|put|patch|delete)\s*\(|orderSubmission|submission/i);
    expect(strip(read('src/services/authServices.js'))).not.toMatch(/orderSubmission|submission/i);
  });
  it('what is drawn knows no submission code: the ticket, the review and the routes name no controller, key or service', () => {
    for (const file of app.filter((p) => /^src\/(features\/ticket\/(OrderTicket|OrderReviewDialog|ReviewSummary|OrderDialogs|reviewModel|ticketModel)|app\/)/.test(p))) {
      expect(strip(read(file)), file).not.toMatch(/orderSubmission|orderRecovery|orderTransport|submissionController|submissionModel|submissionContext|Idempotency|randomUUID|placeOrder|recover\(/);
    }
  });
  it('the hook sends exactly what was reviewed: one submit, of the request the estimate was asked for, and only when the review may be sent (an estimate, and a price that is not old)', () => {
    const hook = strip(read('src/features/ticket/useOrderTicket.js'));
    expect(hook.match(/submission\.submit\(/g)).toHaveLength(1);
    expect(hook).toMatch(/if \(!model\?\.confirmable\) return;\s*if \(submission\.submit\(request, instrument\.symbol\)\)/);
    expect(hook).toMatch(/const reviewed = request !== null && stored\.key === key && asked\.mark === fingerprintOf\(request\);/);
  });
  it('the note of an unresolved order holds no token and is the only storage of the feature', () => {
    expect(strip(read('src/services/unresolvedOrderStore.js'))).not.toMatch(/token|localStorage|document\.cookie|email|fullName/i);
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
    for (const spec of importsOf('src/features/ticket/SubmissionResultPanel.jsx')) expect(spec).toMatch(/^(react|\.\.\/\.\.\/components\/index\.js|\.\.\/orders\/orderStatus\.js|\.\/TicketRow\.jsx|\.\.\/\.\.\/i18n\/index\.js|\.\/messages\.js)$/);
  });
  it('the result panel is drawn by the dialogs of the ticket and the development preview; its fixture only by the preview, which only the route (behind the build-time gate) imports', () => {
    expect(importersOf('src/features/ticket/SubmissionResultPanel.jsx').sort()).toEqual(['src/features/ticket/OrderDialogs.jsx', 'src/features/ticket/SubmissionResultPreview.jsx']);
    expect(importersOf('src/features/ticket/resultFixture.js')).toEqual(['src/features/ticket/SubmissionResultPreview.jsx']);
    expect(importersOf('src/features/ticket/SubmissionResultPreview.jsx')).toEqual(['src/app/pages/StockDetailRoute.jsx']);
    expect(strip(read('src/app/pages/StockDetailRoute.jsx'))).toMatch(/const ResultPreview = import\.meta\.env\.DEV && \(import\.meta\.env\.VITE_API_MODE === 'mock' \|\| !import\.meta\.env\.VITE_API_MODE\)/);
  });
  it('the result panel says nothing of execution, settlement, certain reservation or failure of an order that is not known to have failed', () => {
    const text = strip(read('src/features/ticket/SubmissionResultPanel.jsx')) + strip(read('src/features/ticket/messages.js')); // the words live in the word list
    expect(text).not.toMatch(/berhasil dieksekusi|sudah terisi|pasti sudah ditahan|transaksi gagal|Order gagal|Pengiriman gagal/i);
    expect(text).toMatch(/Status pengiriman order belum dapat dipastikan\./);
    expect(text).toMatch(/Order diterima untuk diproses/);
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
    expect(app.filter((p) => p.startsWith('src/mocks/') && /http\.post\(\s*apiPath\('\/orders'/.test(strip(read(p))))).toEqual(['src/mocks/handlers/orders.js']); // the demo's own placement (src/mocks/orderPlacement.js)
  });
});
