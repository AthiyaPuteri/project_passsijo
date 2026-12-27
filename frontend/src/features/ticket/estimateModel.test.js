// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES } from '../../services/appError.js';
import { describeEstimateFailure } from './estimateModel.js';

const details = (over = {}) => ({ fieldErrors: [], values: {}, ...over });
const field = (issue, values) => new AppError('raw server text', { code: 'VALIDATION_FAILED', status: 400, details: details({ fieldErrors: [{ location: 'query', field: 'x', issue, message: 'raw', ...(values ? { values } : {}) }] }) });
const conflict = (code, values = {}) => new AppError('raw server text', { code, status: 409, details: details({ values }) });

describe('an order the server would not take: which field, and what to write instead', () => {
  it.each([
    ['INVALID_LOT_MULTIPLE', { lotSize: 100 }, 'lots', 'Jumlah harus kelipatan 100 lembar'],
    ['INVALID_PRICE_STEP', { priceStep: '25.00' }, 'price', 'Di tingkat harga ini, harga harus kelipatan Rp25,00'],
    ['PRICE_OUTSIDE_LIMIT', { lowerLimit: '4320.00', upperLimit: '6475.00', referencePrice: '5400.00' }, 'price', 'Harga di luar batas harian. Isi antara Rp4.320,00 dan Rp6.475,00.'],
    ['ORDER_VALUE_TOO_LARGE', { maxOrderValue: '1000000000.00' }, 'lots', 'Nilai satu order paling banyak Rp1.000.000.000,00'],
    ['FEES_EXCEED_VALUE', undefined, 'lots', 'Biaya order ini lebih besar dari nilai jualnya. Tambah jumlah lot.'],
  ])('%s', (issue, values, name, message) => expect(describeEstimateFailure(field(issue, values))).toEqual({ kind: 'refused', field: name, message }));
  it('missing cash names both figures of the server; missing shares what can be sold', () => {
    expect(describeEstimateFailure(conflict('INSUFFICIENT_BUYING_POWER', { required: '540810.00', available: '100000.00' }))).toEqual({ kind: 'refused', field: 'lots', message: 'Daya beli tidak cukup: butuh Rp540.810,00 termasuk biaya, tersedia Rp100.000,00' });
    expect(describeEstimateFailure(conflict('INSUFFICIENT_SHARES', { required: 1000, available: 600 }))).toEqual({ kind: 'refused', field: 'lots', message: 'Saham yang bisa dijual hanya 600 lembar' });
  });
  it.each(['INSTRUMENT_SUSPENDED', 'PAPER_RUN_CLOSED', 'ACCOUNT_NOT_ACTIVE'])('%s is no field\'s fault', (code) => expect(describeEstimateFailure(conflict(code))).toMatchObject({ kind: 'refused', field: null }));
  it('while balances are hidden, missing cash does not tell how much there is', () => {
    expect(describeEstimateFailure(conflict('INSUFFICIENT_BUYING_POWER', { required: '540810.00', available: '100000.00' }), 'id', true).message).toBe('Daya beli tidak cukup untuk order ini');
  });
  it('a figure that is missing or malformed is left out, never shown as it came', () => {
    expect(describeEstimateFailure(field('PRICE_OUTSIDE_LIMIT', { lowerLimit: 4320 })).message).toBe('Harga di luar batas harian');
    expect(describeEstimateFailure(conflict('INSUFFICIENT_BUYING_POWER')).message).toBe('Daya beli tidak cukup untuk order ini');
    expect(describeEstimateFailure(field('NEW_ISSUE'))).toMatchObject({ kind: 'refused', field: null });
  });
});

describe('no answer about the order: it may be asked again', () => {
  it.each(['SERVICE_PAUSED', 'TRADING_RULES_MISSING', 'FEE_SCHEDULE_MISSING', 'CALENDAR_NOT_AVAILABLE', 'SETTLEMENT_CALENDAR_MISSING', 'MARKET_DATA_UNAVAILABLE'])('%s', (code) => {
    expect(describeEstimateFailure(new AppError('raw', { code, status: 503 }))).toMatchObject({ kind: 'failed', message: expect.stringMatching(/Coba lagi nanti\.$/) });
  });
  it.each([new AppError('raw', { code: ERROR_CODES.NETWORK_ERROR }), new AppError('raw', { code: ERROR_CODES.INVALID_RESPONSE }), new AppError('raw', { code: 'DATABASE_BUSY', status: 503 }), new AppError('raw', { code: 'CONFLICT_OF_TOMORROW', status: 409 }), new TypeError('x')])('anything else is "could not be loaded" and shows no server text', (error) => {
    const answer = describeEstimateFailure(error);
    expect(answer.kind).toBe('failed');
    expect(answer.message).not.toMatch(/raw/);
  });
});
