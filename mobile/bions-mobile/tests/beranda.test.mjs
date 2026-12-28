import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRupiah, formatPrice, moneySign, parseMoney } from '../src/utils/money.js';
import { formatLots, orderStatusInfo } from '../src/utils/orders.js';
import { formatDateTimeWib, formatTimeWib } from '../src/utils/datetime.js';
import { errorMessage } from '../src/utils/errors.js';

test('formatRupiah formats string money without Number', () => {
  assert.equal(formatRupiah('15293822.00'), 'Rp15.293.822,00');
  assert.equal(formatRupiah('0.00'), 'Rp0,00');
  assert.equal(formatRupiah('999.5'), 'Rp999,50');
  assert.equal(formatRupiah('1000000000.00'), 'Rp1.000.000.000,00');
  // Beyond Number precision stays exact.
  assert.equal(formatRupiah('12345678901234567.89'), 'Rp12.345.678.901.234.567,89');
});

test('formatRupiah signed uses + and true minus', () => {
  assert.equal(formatRupiah('134822.00', { signed: true }), '+Rp134.822,00');
  assert.equal(formatRupiah('-134822.00', { signed: true }), '−Rp134.822,00');
  assert.equal(formatRupiah('-0.00', { signed: true }), 'Rp0,00');
  assert.equal(formatRupiah('0.00', { signed: true }), 'Rp0,00');
});

test('invalid money returns null, never a fake zero', () => {
  for (const bad of [null, undefined, '', 'abc', 5000, '1,000.00', '1.234.5', '12.345']) {
    assert.equal(formatRupiah(bad), null, String(bad));
  }
  assert.equal(parseMoney('007.10').whole, '7');
});

test('moneySign and formatPrice', () => {
  assert.equal(moneySign('5.00'), 1);
  assert.equal(moneySign('-5.00'), -1);
  assert.equal(moneySign('0.00'), 0);
  assert.equal(moneySign('x'), null);
  assert.equal(formatPrice('5425.00'), '5.425,00');
  assert.equal(formatPrice(null), null);
});

test('orders helpers: lots, status labels', () => {
  assert.equal(formatLots(800), '8 lot');
  assert.equal(formatLots(150), '150 lembar');
  assert.equal(orderStatusInfo('PARTIALLY_FILLED').label, 'Terisi sebagian');
  assert.deepEqual(orderStatusInfo('SOMETHING_NEW'), { ...orderStatusInfo('UNKNOWN'), label: 'Status belum dikenal' });
});

test('WIB formatting', () => {
  assert.equal(formatDateTimeWib('2026-12-16T15:54:58.358Z'), '16 Des 2026, 22.54 WIB');
  assert.equal(formatDateTimeWib('2026-12-31T17:30:00Z'), '1 Jan 2027, 00.30 WIB');
  assert.equal(formatTimeWib('2026-12-16T08:46:20.328Z'), '15.46 WIB');
  assert.equal(formatDateTimeWib('nope'), '');
});

test('503 message honours Retry-After; unknown error keeps reference only when asked', () => {
  assert.equal(
    errorMessage({ status: 503, code: 'DATABASE_BUSY', retryAfter: 5 }),
    'Layanan sedang sibuk. Coba lagi dalam 5 detik.',
  );
  assert.match(errorMessage({ status: 500, requestId: 'abc' }), /abc/);
  assert.doesNotMatch(errorMessage({ status: 500, requestId: 'abc' }, { includeReference: false }), /abc/);
});
