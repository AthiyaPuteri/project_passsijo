/** Hasil yang belum pasti: key pemulihan hanya dilepas setelah server menjawab dengan jelas, dan milik satu pengguna. */
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { onlineManager } = await import('@tanstack/react-query');
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { request } = await import('../src/services/apiClient.js');
const { submitOrder, confirmOutcome, letGoOrder } = await import('../src/services/orderSubmission.js');
const { submitTransfer, confirmTransfer, letGoTransfer, loadPendingTransfer } = await import(
  '../src/services/transferSubmission.js'
);
const accounts = await import('../src/services/accountService.js');
const { listOrders } = await import('../src/services/orderService.js');
const { listTransfers } = await import('../src/services/transferService.js');
const { followRun, useAccountStore } = await import('../src/store/useAccountStore.js');
const { submitCancel, confirmCancel } = await import('../src/services/orderCancel.js');
const { clearPendingOrder, loadPendingOrder, savePendingOrder } = await import('../src/services/pendingOrderStorage.js');
const { isUncertainSend } = await import('../src/utils/errors.js');
const { store } = await import('./support/stub-secure-store.mjs');

const realFetch = globalThis.fetch;
const order = {
  accountId: 1,
  paperRunId: 1,
  instrumentId: 1,
  side: 'BUY',
  orderType: 'LIMIT',
  quantity: 800,
  limitPrice: '5425.00',
  timeInForce: 'DAY',
};
const intent = { order, userId: 1, symbol: 'BNSA', name: 'PT Bank', lotSize: 100 };
const transfer = { accountId: 1, paperRunId: 1, direction: 'TOP_UP', amount: '1000000.00' };
const json = (status, body) => new Response(JSON.stringify(body), { status });
const raw = (status, text) => new Response(text, { status });
const offline = async () => {
  throw new TypeError('Network request failed');
};
/** Jawaban GET /requests/{key}, dengan key dan operasi yang ditanyakan. */
const receiptOf = (url, body) => {
  const { pathname, searchParams } = new URL(url);
  return json(200, { idempotencyKey: pathname.split('/').at(-1), operation: searchParams.get('operation'), ...body });
};

/** Jawaban sukses yang tidak bisa dipercaya: bukan JSON, kosong, atau tanpa data yang diharapkan. */
const BROKEN_REPLIES = { html: () => raw(201, '<html>proxy</html>'), empty: () => raw(201, ''), partial: () => json(201, {}) };

const signIn = () => useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', refreshToken: 'r1', user: { userId: 1 } });

beforeEach(() => {
  store.clear();
  signIn();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  onlineManager.setOnline(true);
});

test('a success reply that is not JSON is an error, but a real 204 is still empty', async () => {
  globalThis.fetch = async () => raw(200, '<html>login wifi</html>');
  await assert.rejects(request('/accounts'), { code: 'INVALID_RESPONSE' });
  globalThis.fetch = async () => new Response(null, { status: 204 });
  assert.equal(await request('/watchlists/1/items/2', { method: 'DELETE' }), null);
  assert.equal(isUncertainSend({ code: 'INVALID_RESPONSE', status: 201 }), true, 'posts are not offered a blind resend');
});

for (const [name, reply] of Object.entries(BROKEN_REPLIES)) {
  test(`order, transfer and cancel stay uncertain after a ${name} success reply`, async () => {
    globalThis.fetch = async () => reply();
    const placed = await submitOrder(intent);
    assert.equal(placed.kind, 'uncertain');
    assert.equal((await loadPendingOrder(1)).idempotencyKey, placed.pending.idempotencyKey);

    const moved = await submitTransfer({ transfer, userId: 1 });
    assert.equal(moved.kind, 'uncertain');
    assert.equal((await loadPendingTransfer(1)).idempotencyKey, moved.pending.idempotencyKey);

    const target = { orderId: 500 + name.length, version: 1 };
    const canceled = await submitCancel(target);
    assert.equal(canceled.kind, 'uncertain');
    assert.equal((await submitCancel(target)).idempotencyKey, canceled.idempotencyKey, 'same key for the same cancel');
  });
}

/** Isi yang cocok untuk order, transfer, dan batal. */
const DONE = { outcome: 'COMPLETED', httpStatus: 201, response: { orderId: 7, transferId: 7, status: 'QUEUED' } };

test('an unclear receipt stays pending and keeps the key; a clear one releases it', async () => {
  globalThis.fetch = offline;
  const { pending } = await submitOrder(intent);
  const moved = (await submitTransfer({ transfer, userId: 1 })).pending;
  const unclear = [
    () => raw(200, 'oops'),
    () => raw(200, ''),
    (url) => receiptOf(url, { outcome: 'SOMETHING_NEW', httpStatus: 200, response: { orderId: 7, status: 'QUEUED' } }),
    (url) => receiptOf(url, { outcome: 'COMPLETED', httpStatus: 201, response: null }),
    (url) => receiptOf(url, { outcome: 'REJECTED', httpStatus: 409, response: {} }),
    // Hasil permintaan lain: key atau operasinya tidak sama dengan yang ditanyakan.
    (url) => receiptOf(url, { ...DONE, idempotencyKey: 'another-key' }),
    (url) => receiptOf(url, { ...DONE, operation: 'OPEN_ACCOUNT' }),
    () => json(200, DONE),
  ];
  for (const reply of unclear) {
    globalThis.fetch = async (url) => reply(url);
    assert.equal((await confirmOutcome(pending)).kind, 'pending');
    assert.equal((await confirmTransfer(moved)).kind, 'pending');
    assert.equal((await confirmCancel({ orderId: 7, version: 1, idempotencyKey: 'k' })).kind, 'pending');
  }
  assert.equal((await loadPendingOrder(1)).idempotencyKey, pending.idempotencyKey);
  assert.equal((await loadPendingTransfer(1)).idempotencyKey, moved.idempotencyKey);

  globalThis.fetch = async (url) => receiptOf(url, DONE);
  assert.equal((await confirmOutcome(pending)).kind, 'accepted');
  assert.equal(await loadPendingOrder(1), null);
  globalThis.fetch = async (url) =>
    receiptOf(url, { outcome: 'REJECTED', httpStatus: 409, response: { error: { code: 'TOP_UP_LIMIT_REACHED' } } });
  assert.equal((await confirmTransfer(moved)).error.code, 'TOP_UP_LIMIT_REACHED');
  assert.equal(await loadPendingTransfer(1), null);
});

test('two people on one phone: neither overwrites the other’s unresolved key', async () => {
  globalThis.fetch = offline;
  const first = (await submitOrder(intent)).pending;
  const firstTransfer = (await submitTransfer({ transfer, userId: 1 })).pending;

  globalThis.fetch = async (url) =>
    String(url).endsWith('/transfers')
      ? json(201, { transferId: 3, status: 'COMPLETED' })
      : json(201, { orderId: 2, status: 'QUEUED' });
  assert.equal((await submitOrder({ ...intent, userId: 2 })).kind, 'accepted');
  assert.equal((await submitTransfer({ transfer, userId: 2 })).kind, 'accepted');

  assert.equal(await loadPendingOrder(2), null);
  assert.equal((await loadPendingOrder(1)).idempotencyKey, first.idempotencyKey);
  assert.equal((await loadPendingTransfer(1)).idempotencyKey, firstTransfer.idempotencyKey);
});

test('a key saved by the previous app version is still found by its owner only', async () => {
  const old = { ...intent, idempotencyKey: 'old-key', savedAt: 'x', sentAt: 'x' };
  store.set('bions.pendingOrder.v1', JSON.stringify(old));
  assert.equal(await loadPendingOrder(2), null);

  let key = null;
  globalThis.fetch = async (_url, init) => {
    key = init.headers['Idempotency-Key'];
    return json(201, { orderId: 5, status: 'QUEUED' });
  };
  await submitOrder({ ...intent, userId: 2 });
  assert.ok(store.has('bions.pendingOrder.v1'), 'user 2 leaves it alone');
  await submitOrder(intent);
  assert.equal(key, 'old-key', 'the owner resends with the same key');
  assert.equal(await loadPendingOrder(1), null);
  assert.equal(store.has('bions.pendingOrder.v1'), false);
});

test('a late answer for an old intent does not delete a newer one', async () => {
  await savePendingOrder({ ...intent, idempotencyKey: 'newer' });
  await clearPendingOrder({ ...intent, idempotencyKey: 'older' });
  assert.equal((await loadPendingOrder(1)).idempotencyKey, 'newer');
});

/** Order dan transfer memakai satu aturan yang sama, jadi diuji dengan tabel yang sama. */
const FLOWS = {
  order: {
    send: (extra) => submitOrder({ ...intent, ...extra }),
    change: () => submitOrder({ ...intent, order: { ...order, limitPrice: '5400.00' } }),
    load: () => loadPendingOrder(1),
    letGo: letGoOrder,
    placed: { orderId: 5, status: 'QUEUED' },
  },
  transfer: {
    send: (extra) => submitTransfer({ transfer, userId: 1, ...extra }),
    change: () => submitTransfer({ transfer: { ...transfer, amount: '2000000.00' }, userId: 1 }),
    load: () => loadPendingTransfer(1),
    letGo: letGoTransfer,
    placed: { transferId: 5, status: 'COMPLETED' },
  },
};
const refuse = (status, code) => () => json(status, { error: { code } });
const PHONE_OFFLINE = () => assert.fail('nothing may leave the phone');
const TOO_SLOW = (init, t) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    t.mock.timers.tick(15000);
  });

/** Server yang menjawab setiap POST dengan `answer` dan belum punya hasil apa pun. @returns {string[]} key yang terkirim. */
function serve(answer, t) {
  const keys = [];
  signIn();
  onlineManager.setOnline(answer !== PHONE_OFFLINE);
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/auth/refresh')) return json(200, { accessToken: 'new', refreshToken: 'r2' });
    if (url.endsWith('/me')) return json(200, { userId: 1 });
    if (init.method === 'GET') return json(404, { error: { code: 'REQUEST_NOT_FOUND' } });
    keys.push(init.headers['Idempotency-Key']);
    return answer(init, t);
  };
  return keys;
}

/** Jawaban POST → hasil kiriman pertama → hasil kirim ulang. 'uncertain' mempertahankan catatan; yang lain melepasnya. */
const ANSWERS = [
  ['0 connection lost', offline, 'uncertain', 'uncertain'],
  ['0 no answer in time', TOO_SLOW, 'uncertain', 'uncertain'],
  ['0 phone offline, never sent', PHONE_OFFLINE, 'retryable', 'uncertain'],
  ['201 without the data', () => json(201, {}), 'uncertain', 'uncertain'],
  ['201 that is not JSON', () => raw(201, '<html>proxy</html>'), 'uncertain', 'uncertain'],
  ['400 VALIDATION_FAILED', refuse(400, 'VALIDATION_FAILED'), 'rejected', 'rejected'],
  ['401 token expired, renewed', refuse(401, 'TOKEN_EXPIRED'), 'retryable', 'uncertain'],
  ['401 session ended', refuse(401, 'SESSION_ENDED'), 'rejected', 'uncertain'],
  ['403 from a filter', () => raw(403, '<html>blocked</html>'), 'retryable', 'uncertain'],
  ['404 ACCOUNT_NOT_FOUND', refuse(404, 'ACCOUNT_NOT_FOUND'), 'rejected', 'rejected'],
  ['404 from a proxy', () => raw(404, '<html>not found</html>'), 'rejected', 'uncertain'],
  ['409 PAPER_RUN_CLOSED', refuse(409, 'PAPER_RUN_CLOSED'), 'rejected', 'rejected'],
  ['409 REQUEST_IN_PROGRESS', refuse(409, 'REQUEST_IN_PROGRESS'), 'uncertain', 'uncertain'],
  ['409 IDEMPOTENCY_KEY_REUSED', refuse(409, 'IDEMPOTENCY_KEY_REUSED'), 'rejected', 'uncertain'],
  ['422 refused', refuse(422, 'ORDER_VALUE_TOO_LARGE'), 'rejected', 'rejected'],
  ['429 TOO_MANY_REQUESTS', refuse(429, 'TOO_MANY_REQUESTS'), 'retryable', 'uncertain'],
  ['500 INTERNAL_ERROR', refuse(500, 'INTERNAL_ERROR'), 'uncertain', 'uncertain'],
  ['502 from a proxy', () => raw(502, '<html>bad gateway</html>'), 'uncertain', 'uncertain'],
  ['503 DATABASE_BUSY', refuse(503, 'DATABASE_BUSY'), 'retryable', 'uncertain'],
  ['503 OUTCOME_UNCONFIRMED', refuse(503, 'OUTCOME_UNCONFIRMED'), 'uncertain', 'uncertain'],
  ['503 from a proxy', () => raw(503, '<html>unavailable</html>'), 'uncertain', 'uncertain'],
];

for (const [name, flow] of Object.entries(FLOWS)) {
  for (const [answer, reply, first, again] of ANSWERS) {
    test(`${name}, ${answer}: first send ${first}, resend ${again}`, async (t) => {
      if (reply === TOO_SLOW) t.mock.timers.enable({ apis: ['setTimeout'] });
      serve(reply, t);
      assert.equal((await flow.send()).kind, first);
      assert.equal((await flow.load()) !== null, first === 'uncertain', 'a note stays only while the result is uncertain');
      serve(() => json(201, flow.placed));
      assert.equal((await flow.change()).kind, first === 'uncertain' ? 'blocked' : 'accepted', 'a changed request');

      store.clear();
      const [key] = [serve(offline), await flow.send()][0];
      const resent = serve(reply, t);
      assert.equal((await flow.send()).kind, again);
      assert.deepEqual(resent, reply === PHONE_OFFLINE ? [] : [key], 'one resend, with the same key');
      assert.equal((await flow.load())?.idempotencyKey ?? null, again === 'uncertain' ? key : null);
      if (again !== 'uncertain') return;
      const last = serve(() => json(201, flow.placed));
      assert.equal((await flow.send()).kind, 'accepted');
      assert.deepEqual(last, [key], 'never a new key while the first may have happened');
    });
  }

  test(`${name}: letting go needs the server to say that it has no result`, async () => {
    serve(offline);
    const { pending } = await flow.send();
    for (const reply of [offline, () => raw(200, 'oops'), refuse(401, 'SESSION_ENDED'), refuse(503, 'DATABASE_BUSY'), () => raw(404, '')]) {
      signIn();
      globalThis.fetch = reply;
      assert.equal((await flow.letGo(pending)).kind, 'pending');
      assert.equal((await flow.load()).idempotencyKey, pending.idempotencyKey);
    }
    const keys = serve(() => json(201, flow.placed));
    assert.equal((await flow.letGo(pending)).kind, 'released');
    assert.equal(await flow.load(), null);
    assert.equal((await flow.change()).kind, 'accepted');
    assert.notEqual(keys[0], pending.idempotencyKey);
  });

  test(`${name}: letting go shows the result when the server has one after all`, async () => {
    serve(offline);
    const { pending } = await flow.send();
    globalThis.fetch = async (url) => receiptOf(url, DONE);
    assert.equal((await flow.letGo(pending)).kind, 'accepted');
  });

  test(`${name}: a resend keeps its key even when the note is gone`, async () => {
    const keys = serve(refuse(503, 'DATABASE_BUSY'));
    assert.equal((await flow.send({ idempotencyKey: 'first-key' })).kind, 'uncertain');
    assert.deepEqual(keys, ['first-key']);
    assert.equal((await flow.load()).idempotencyKey, 'first-key');
  });
}

test('a list answer without its list is an error, not "no accounts" or "no orders"', async () => {
  for (const body of [{}, { data: null }, { data: {} }, null]) {
    globalThis.fetch = async () => json(200, body);
    await assert.rejects(accounts.getAccounts(), { code: 'INVALID_RESPONSE' });
    await assert.rejects(accounts.getPositions(1), { code: 'INVALID_RESPONSE' });
    await assert.rejects(listOrders({ accountId: 1 }), { code: 'INVALID_RESPONSE' });
    await assert.rejects(listTransfers({ accountId: 1 }), { code: 'INVALID_RESPONSE' });
  }
  globalThis.fetch = async () => json(200, { data: [] });
  assert.deepEqual(await accounts.getAccounts(), []);
  assert.deepEqual((await listOrders({ accountId: 1 })).data, []);
});

test('cash of a run the app does not know reloads the account; the known run does not', async () => {
  let loads = 0;
  globalThis.fetch = async () => {
    loads += 1;
    return json(200, { data: [{ accountId: 1, status: 'ACTIVE', label: 'A', activeRun: { paperRunId: 12, runNumber: 2 } }] });
  };
  useAccountStore.setState({ status: 'ready', activeAccountId: 1, activePaperRunId: 11, activeRunNumber: 1 });
  followRun({ settledCash: '1.00', paperRunId: 11 });
  followRun({ settledCash: '1.00' });
  assert.equal(loads, 0);
  const answer = { settledCash: '1.00', paperRunId: 12 };
  assert.equal(followRun(answer), answer);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(loads, 1);
  assert.equal(useAccountStore.getState().activeRunNumber, 2);
  useAccountStore.getState().reset();
});
