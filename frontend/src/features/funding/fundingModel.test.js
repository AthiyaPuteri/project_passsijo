import { describe, expect, it } from 'vitest';
import { AppError } from '../../services/appError.js';
import { cashAfter, checkAmount, describeTransfer, describeTransferFailure, directionOf, typedMoney } from './fundingModel.js';

describe('the amount the customer types', () => {
  it('reads dots as thousands and a comma as cents', () => {
    expect(checkAmount('1.000.000', 'TOP_UP', null)).toEqual({ ok: true, value: '1000000.00' });
    expect(checkAmount('250000,5', 'TOP_UP', null)).toEqual({ ok: true, value: '250000.50' });
  });

  it('says what is wrong, without guessing', () => {
    expect(checkAmount('', 'TOP_UP', null)).toEqual({ ok: false, key: 'amount.EMPTY' });
    expect(checkAmount('Rp1.000', 'TOP_UP', null)).toEqual({ ok: false, key: 'amount.INVALID_FORMAT' });
    expect(checkAmount('0', 'TOP_UP', null)).toEqual({ ok: false, key: 'amount.NOT_POSITIVE' });
    expect(checkAmount('-5', 'TOP_UP', null)).toEqual({ ok: false, key: 'amount.NEGATIVE_NOT_ALLOWED' });
  });

  it('a withdrawal above the withdrawable cash is caught before sending; a top-up is not limited here (only the server knows the daily limit)', () => {
    expect(checkAmount('3.427.156', 'WITHDRAW', '3427155.50')).toMatchObject({ ok: false, key: 'amount.ABOVE_WITHDRAWABLE', values: { max: 'Rp3.427.155,50' } });
    expect(checkAmount('3.427.155,50', 'WITHDRAW', '3427155.50')).toEqual({ ok: true, value: '3427155.50' });
    expect(checkAmount('999.999.999', 'TOP_UP', '1.00').ok).toBe(true);
  });
});

describe('helpers', () => {
  it('anything but WITHDRAW in the address is a top-up', () => {
    expect(directionOf('WITHDRAW')).toBe('WITHDRAW');
    for (const value of [null, 'withdraw', 'TOP_UP', 'x']) expect(directionOf(value)).toBe('TOP_UP');
  });

  it('works out the cash after the transfer exactly, and types money back as the customer would', () => {
    expect(cashAfter('4992500.00', 'TOP_UP', '1000000.00')).toBe('5992500.00');
    expect(cashAfter('4992500.00', 'WITHDRAW', '0.50')).toBe('4992499.50');
    expect(cashAfter(null, 'TOP_UP', '1.00')).toBeNull();
    expect(typedMoney('3427155.50')).toBe('3.427.155,50');
    expect(typedMoney('1000000.00')).toBe('1.000.000');
  });

  it('a history row is signed, and a refused one says why in words', () => {
    const base = { transferId: 1, amount: '10.00', bankLabel: 'Dompet demo (SIM)', failureCode: null, completedAt: '2026-12-10T07:00:00Z', failedAt: null, createdAt: '2026-12-10T07:00:00Z' };
    expect(describeTransfer({ ...base, direction: 'TOP_UP', status: 'COMPLETED' })).toMatchObject({ amount: '10.00', kind: 'Tambah dana', statusText: 'Selesai', statusTone: 'naik', note: 'Lewat Dompet demo (SIM)' });
    expect(describeTransfer({ ...base, direction: 'WITHDRAW', status: 'FAILED', failureCode: 'INSUFFICIENT_FUNDS' }, 'en')).toMatchObject({ amount: '-10.00', kind: 'Withdraw funds', statusText: 'Refused', failed: true, note: 'Not enough funds' });
  });
});

describe('a transfer that did not complete', () => {
  const error = (status, code, values = {}, extra = {}) => new AppError('x', { status, code, details: { kind: 'object', fieldErrors: [], values }, ...extra });

  it('names the limit and the money from the server\'s details', () => {
    expect(describeTransferFailure(error(409, 'TOP_UP_LIMIT_REACHED', { dailyLimit: '100000000.00', usedToday: '99500000.00', requested: '1000000.00' })).text).toBe('Melebihi batas tambah dana per hari (Rp100.000.000,00). Hari ini sudah ditambah Rp99.500.000,00.');
    expect(describeTransferFailure(error(409, 'INSUFFICIENT_FUNDS', { available: '12.00' }), 'en').text).toBe('Not enough withdrawable funds. Available: Rp12,00.');
    expect(describeTransferFailure(error(409, 'INSUFFICIENT_FUNDS')).text).toBe('Dana yang bisa ditarik tidak cukup');
  });

  it('a lost answer is uncertain, never "failed": the money may have moved', () => {
    for (const lost of [error(null, 'NETWORK_ERROR', {}, { outcomeUncertain: true }), error(502, 'HTTP_ERROR'), error(201, 'INVALID_RESPONSE', {}, { outcomeUncertain: true })]) {
      expect(describeTransferFailure(lost)).toMatchObject({ tone: 'uncertain', uncertain: true });
    }
    expect(describeTransferFailure(error(503, 'SERVICE_PAUSED'))).toMatchObject({ tone: 'error', uncertain: false });
    expect(describeTransferFailure(error(401, 'TOKEN_EXPIRED')).text).toMatch(/Masuk lagi/);
  });

  it('on a resend only the server\'s own refusal of the request settles it', () => {
    const resent = (...args) => describeTransferFailure(error(...args), 'id', false, true);
    for (const [status, code] of [[429, 'RATE_LIMITED'], [403, 'NON_JSON_ERROR_RESPONSE'], [403, 'FORBIDDEN'], [404, 'NON_JSON_ERROR_RESPONSE'], [401, 'TOKEN_EXPIRED'], [503, 'SERVICE_PAUSED'], [null, 'NETWORK_ERROR']]) {
      expect(resent(status, code), `${status} ${code}`).toMatchObject({ tone: 'uncertain', uncertain: true });
    }
    expect(resent(409, 'REQUEST_IN_PROGRESS', {}, { outcomeUncertain: true })).toMatchObject({ uncertain: true });
    expect(resent(401, 'TOKEN_EXPIRED').text).toMatch(/Masuk lagi/);
    expect(resent(503, 'SERVICE_PAUSED').text).toMatch(/dihentikan sementara/); // the server did answer
    expect(resent(429, 'RATE_LIMITED').text).toMatch(/Terlalu banyak permintaan/);
    for (const [status, code] of [[409, 'INSUFFICIENT_FUNDS'], [400, 'VALIDATION_FAILED'], [404, 'PAPER_RUN_NOT_FOUND']]) expect(resent(status, code), code).toMatchObject({ uncertain: false });
  });
});
