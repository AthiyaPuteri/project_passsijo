import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { submitTransfer, confirmTransfer, loadPendingTransfer } = await import('../src/services/transferSubmission.js');
const { loadPendingOrder } = await import('../src/services/pendingOrderStorage.js');
const { checkTransfer, cashAfter } = await import('../src/utils/transferValidation.js');
const { transferErrorMessage, transferIssueMessage } = await import('../src/utils/errors.js');
const { texts } = await import('../src/i18n/texts.js');
const { store } = await import('./support/stub-secure-store.mjs');

const realFetch = globalThis.fetch;
const transfer = { accountId: 1, paperRunId: 2, direction: 'TOP_UP', amount: '1000000.00' };
const respond = (status, body) => new Response(JSON.stringify(body), { status });
let calls;

beforeEach(() => {
  calls = [];
  store.clear();
  useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', user: { userId: 1 } });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function fakeFetch(handler) {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, key: init.headers['Idempotency-Key'], body: init.body });
    return handler(String(url), init, calls.length);
  };
}

test('checkTransfer: required, zero, valid string amount, withdraw limited by withdrawable cash', () => {
  assert.equal(checkTransfer({ direction: 'TOP_UP', amountDigits: '' }).issue.code, 'AMOUNT_REQUIRED');
  assert.equal(checkTransfer({ direction: 'TOP_UP', amountDigits: '0' }).issue.code, 'AMOUNT_ZERO');
  const ok = checkTransfer({ direction: 'TOP_UP', amountDigits: '999999999999' });
  assert.deepEqual(ok, { amount: '999999999999.00', issue: null, isValid: true });
  const over = checkTransfer({ direction: 'WITHDRAW', amountDigits: '5000001', withdrawableCash: '5000000.50' });
  assert.equal(over.issue.code, 'INSUFFICIENT_FUNDS');
  assert.equal(transferIssueMessage(over.issue), 'Kas yang bisa ditarik hanya Rp5.000.000,50');
  assert.equal(
    checkTransfer({ direction: 'WITHDRAW', amountDigits: '5000000', withdrawableCash: '5000000.50' }).isValid,
    true,
  );
  assert.equal(
    checkTransfer({ direction: 'WITHDRAW', amountDigits: '9', withdrawableCash: null }).isValid,
    true,
    'unknown cash: server decides',
  );
});

test('cashAfter adds or subtracts with BigInt cents', () => {
  assert.equal(cashAfter('4992500.00', '1000000.00', 'TOP_UP'), '5992500.00');
  assert.equal(cashAfter('4992500.00', '5000000.00', 'WITHDRAW'), '-7500.00');
  assert.equal(cashAfter(null, '1.00', 'TOP_UP'), null);
  assert.equal(texts.quickAmount('10000000'), 'Rp10 juta');
});

test('server refusals have Indonesian messages with the details', () => {
  const limit = {
    code: 'TOP_UP_LIMIT_REACHED',
    status: 409,
    details: { dailyLimit: '100000000.00', usedToday: '99500000.00', requested: '1000000.00' },
  };
  assert.equal(
    transferErrorMessage(limit),
    'Batas tambah dana virtual Rp100.000.000,00 per hari. Hari ini sudah terpakai Rp99.500.000,00.',
  );
  const funds = { code: 'INSUFFICIENT_FUNDS', status: 409, details: { requested: '9.00', available: '1.00' } };
  assert.equal(transferErrorMessage(funds), 'Kas yang bisa ditarik hanya Rp1,00');
  assert.match(transferErrorMessage({ code: 'SERVICE_PAUSED', status: 503 }), /dana virtual sedang dihentikan/);
});

test('accepted: key saved before sending, body has no accountId, pending cleared, order pending untouched', async () => {
  let savedDuringSend = null;
  fakeFetch(async () => {
    savedDuringSend = await loadPendingTransfer(1);
    return respond(201, { transferId: 7, direction: 'TOP_UP', amount: '1000000.00', status: 'COMPLETED' });
  });
  const result = await submitTransfer({ transfer, userId: 1 });
  assert.equal(result.kind, 'accepted');
  assert.equal(calls[0].url, 'http://api.test/api/v1/accounts/1/transfers');
  assert.deepEqual(JSON.parse(calls[0].body), { paperRunId: 2, direction: 'TOP_UP', amount: '1000000.00' });
  assert.equal(savedDuringSend.idempotencyKey, calls[0].key);
  assert.equal(await loadPendingTransfer(1), null);
  assert.equal(await loadPendingOrder(1), null);
});

test('timeout keeps the key; the same intent reuses it; confirm uses operation=TOP_UP', async () => {
  fakeFetch(async () => {
    throw new TypeError('Network request failed');
  });
  const first = await submitTransfer({ transfer, userId: 1 });
  assert.equal(first.kind, 'uncertain');
  const key = first.pending.idempotencyKey;
  assert.equal(await loadPendingTransfer(2), null, 'other user does not see it');

  fakeFetch(async () => respond(404, { error: { code: 'REQUEST_NOT_FOUND' } }));
  assert.equal((await confirmTransfer(first.pending)).kind, 'pending');
  assert.match(calls.at(-1).url, new RegExp(`/requests/${key}\\?operation=TOP_UP$`));

  fakeFetch(async () => respond(201, { transferId: 8, status: 'COMPLETED' }));
  const again = await submitTransfer({ transfer, userId: 1 });
  assert.equal(again.kind, 'accepted');
  assert.equal(calls.at(-1).key, key, 'same key for the same intent');
});

test('different intent while one is uncertain: blocked, nothing new sent', async () => {
  fakeFetch(async () => {
    throw new TypeError('Network request failed');
  });
  await submitTransfer({ transfer, userId: 1 });
  calls = [];
  fakeFetch(async () => respond(404, { error: { code: 'REQUEST_NOT_FOUND' } }));
  const other = await submitTransfer({ transfer: { ...transfer, direction: 'WITHDRAW' }, userId: 1 });
  assert.equal(other.kind, 'blocked');
  assert.equal(calls.filter((call) => call.method === 'POST').length, 0);
});

test('409 refusal clears the key (next try is a new intent)', async () => {
  fakeFetch(async () =>
    respond(409, {
      error: { code: 'TOP_UP_LIMIT_REACHED', details: { dailyLimit: '100000000.00', usedToday: '0.00' } },
    }),
  );
  const result = await submitTransfer({ transfer, userId: 1 });
  assert.equal(result.kind, 'rejected');
  assert.equal(result.error.code, 'TOP_UP_LIMIT_REACHED');
  assert.equal(await loadPendingTransfer(1), null);
});

test('formatDayHeading: judul kelompok tanggal riwayat', async () => {
  const { formatDayHeading, jakartaDayKey } = await import('../src/utils/datetime.js');
  const now = Date.parse('2026-12-21T05:00:00Z');
  assert.equal(formatDayHeading('2026-12-17', 'Hari ini', now), '17 Desember 2026');
  assert.equal(formatDayHeading('2026-12-21', 'Hari ini', now), 'Hari ini');
  assert.equal(formatDayHeading('unknown', 'Hari ini', now), '');
  assert.equal(jakartaDayKey('2026-12-17T18:30:00Z'), '2026-12-18');
});
