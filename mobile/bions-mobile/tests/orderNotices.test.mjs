/** Notifikasi order di HP (store/orderNotices), dengan tiruan Firebase dan expo-notifications. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeFirebase } from './support/fakeFirebase.mjs';
import * as phone from './support/stub-expo-notifications.mjs';

process.env.EXPO_PUBLIC_BACKEND = 'firebase';
process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-key';
process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID = 'p';
delete process.env.EXPO_PUBLIC_API_BASE_URL;

const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { useUiStore } = await import('../src/store/useUiStore.js');
await import('../src/store/orderNotices.js');
const onboarding = await import('../src/services/onboardingService.js');
const me = await import('../src/services/meService.js');
const accounts = await import('../src/services/accountService.js');
const orders = await import('../src/services/orderService.js');
const market = await import('../src/firebase/market.js');
const { notificationTarget } = await import('../src/utils/notifications.js');

const PASSWORD = 'sandi-contoh-panjang';
/** Senin 21 Des 2026, 10.00 WIB: sesi pertama. */
const OPEN = Date.parse('2026-12-21T10:00:00+07:00');
const CLOSE = market.closesAt('2026-12-21');
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('order yang akan terisi atau berakhir dijadwalkan di HP, dan mengikuti saklar, batal, dan keluar', async () => {
  const firebase = fakeFirebase();
  globalThis.fetch = firebase.fetch;
  Date.now = () => OPEN;
  await onboarding.register({ username: 'budi', email: 'budi@example.com', password: PASSWORD });
  await useAuthStore.getState().login({ username: 'budi', password: PASSWORD, deviceLabel: 'HP tes' });
  await me.decideConsent({ purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
  const { questionnaireVersion, questions } = await onboarding.getQuestionnaire();
  await onboarding.submitRiskAssessment(questionnaireVersion, Object.fromEntries(questions.map(({ id }) => [id, 'B'])));
  await onboarding.submitApplication(onboarding.newApplicationKey());
  const [account] = await accounts.getAccounts();

  const day = market.dayOf(1, '2026-12-21');
  const place = (limitPrice, key) =>
    orders.placeOrder({
      accountId: account.accountId, paperRunId: account.activeRun.paperRunId, instrumentId: 1, side: 'BUY', quantity: 100,
      limitPrice: `${limitPrice}.00`,
    }, key);
  const soon = await place(day.upper, 'k1');
  await settle();
  assert.deepEqual(phone.planned, [], 'nothing is planned until the user turns it on');

  useUiStore.getState().setOrderNotices(true);
  await settle();
  assert.equal(phone.planned.length, 1);
  const [{ content, trigger }] = phone.planned;
  assert.deepEqual(notificationTarget(content.data.deepLink), { route: 'orderDetail', orderId: soon.orderId });
  assert.ok(trigger.date > OPEN && trigger.date <= OPEN + 2 * 60_000);

  // Yang dijadwalkan sama dengan yang kemudian benar-benar terjadi.
  const never = await place(day.lower, 'k2');
  await settle();
  assert.equal(phone.planned.length, 2);
  Date.now = () => trigger.date;
  const filled = await orders.getOrder(soon.orderId);
  assert.equal(filled.status, 'FILLED');
  assert.equal(Date.parse(filled.fills[0].executedAt), trigger.date);
  await settle();
  assert.equal(phone.planned.length, 2, 'a due notice that Android still holds back is kept');
  phone.planned.splice(phone.planned.findIndex((item) => item.trigger.date === trigger.date), 1); // Android shows it now
  await accounts.getAccounts();
  await settle();
  assert.equal(phone.planned.length, 1, 'and it is not announced twice');
  const match = market.firstMatch({ instrumentId: 1, date: '2026-12-21', side: 'BUY', limit: day.lower, after: OPEN, now: CLOSE });
  assert.equal(phone.planned[0].trigger.date, match?.at ?? CLOSE);

  // Baca yang dimulai sebelum pembatalan dan baru dijawab sesudahnya.
  let answerOldRead;
  const realFetch = firebase.fetch;
  globalThis.fetch = async (...args) => {
    const old = await realFetch(...args);
    globalThis.fetch = realFetch;
    await new Promise((resolve) => (answerOldRead = resolve));
    return old;
  };
  const oldRead = accounts.getAccounts();
  await settle();
  await orders.cancelOrder(never.orderId, null, 'k3');
  await settle();
  assert.deepEqual(phone.planned, [], 'a cancelled order is not announced');
  answerOldRead();
  await oldRead;
  await settle();
  assert.deepEqual(phone.planned, [], 'an older answer does not bring it back');

  await place(day.upper, 'k4');
  await settle();
  assert.equal(phone.planned.length, 1);
  const { date } = phone.planned[0].trigger;
  Date.now = () => date;
  await accounts.getAccounts();
  await settle();
  assert.equal(phone.planned.length, 1);
  await useAuthStore.getState().logout();
  await settle();
  assert.deepEqual(phone.planned, [], 'nothing of this person appears after signing out');
  assert.equal(phone.dismissed, 1);
  assert.equal(phone.cleared, 1, 'nor does an earlier tap open an order for the next person');
});
