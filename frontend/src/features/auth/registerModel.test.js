// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODES, emptyDetails } from '../../services/appError.js';
import { describeFormProblems, describeRegisterFailure, registerCopy } from './registerModel.js';

const REGISTER_COPY = registerCopy();
import { readRegistrationHandoff } from './registrationHandoff.js';

const NOW = Date.parse('2026-12-18T03:00:00Z'); // 10.00 WIB
const fieldErrors = (...items) => ({ ...emptyDetails('array'), fieldErrors: items.map(([field, issue]) => ({ location: 'body', field, issue, message: 'server text' })) });
const describe_ = (options) => describeRegisterFailure(new AppError('server text that must not be shown', options), NOW);

describe('the messages for what the client found wrong', () => {
  it('has none for a valid registration', () => {
    expect(describeFormProblems({ username: 'budi_01', email: 'a@b.co', password: 'x' })).toEqual({});
  });
  it('says each problem in Indonesian, per field', () => {
    const messages = describeFormProblems({ username: 'Budi', email: 'nope', password: '' });
    expect(messages.username).toMatch(/huruf kecil, angka, titik, atau garis bawah/);
    expect(messages.email).toMatch(/alamat email yang lengkap/);
    expect(messages.password).toBe('Sandi wajib diisi');
  });
  it('makes no promise about the minimum length of a password (D-02)', () => {
    const everything = JSON.stringify([REGISTER_COPY, describeFormProblems({ username: '', email: '', password: 'a'.repeat(80) })]);
    expect(everything).not.toMatch(/\b15\b|minimal \d+ karakter|at least/i);
    expect(everything).toMatch(/72 byte/);
  });
});

describe('the copy invents no consent and no legal text (D-03, D-04)', () => {
  it('the agreement names the two documents (as links the form fills in) and shows none of their text', () => {
    expect(REGISTER_COPY.agree).toBe('Saya menyetujui {terms} dan {privacy}');
    const { agree, ...rest } = REGISTER_COPY;
    expect(agree).toBeTruthy();
    expect(JSON.stringify(rest)).not.toMatch(/Saya (sudah membaca|menyetujui)|Baca syarat|Baca kebijakan|Syarat penggunaan|Kebijakan privasi/);
  });
});

describe('an answer of uncertain meaning (the account may exist)', () => {
  it.each([
    ['a timeout', { code: ERROR_CODES.REQUEST_TIMEOUT, outcomeUncertain: true }],
    ['a lost connection', { code: ERROR_CODES.NETWORK_ERROR, outcomeUncertain: true }],
    ['a gateway page', { status: 504, code: ERROR_CODES.NON_JSON_ERROR_RESPONSE, outcomeUncertain: true }],
    ['an unreadable 201', { status: 201, code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true }],
  ])('%s is "uncertain", worded as neither done nor failed, and points to signing in', (_name, options) => {
    const result = describe_(options);
    expect(result).toMatchObject({ kind: 'uncertain', tone: 'warning', message: REGISTER_COPY.uncertain, fieldErrors: {} });
    expect(result.message).toMatch(/belum dapat dipastikan/);
    expect(result.message).toMatch(/Coba masuk/);
    expect(result.message).not.toMatch(/gagal|berhasil dibuat|coba lagi mendaftar/i);
  });
});

describe('refusals of the server', () => {
  it('409 USERNAME_TAKEN and EMAIL_TAKEN go to their own field', () => {
    expect(describe_({ status: 409, code: 'USERNAME_TAKEN' })).toMatchObject({ kind: 'fields', fieldErrors: { username: expect.stringMatching(/sudah dipakai/) } });
    const email = describe_({ status: 409, code: 'EMAIL_TAKEN' });
    expect(email.fieldErrors.email).toMatch(/sudah terdaftar/);
    expect(email.fieldErrors.username).toBeUndefined();
  });
  it('400 maps the fields it knows and never shows the server text', () => {
    const result = describe_({ status: 400, code: 'VALIDATION_FAILED', details: fieldErrors(['password', 'TOO_SHORT'], ['username', 'INVALID_FORMAT'], ['email', 'INVALID_FORMAT'], ['role', 'X']) });
    expect(result.fieldErrors).toEqual({
      password: expect.stringMatching(/terlalu pendek/),
      username: expect.stringMatching(/huruf kecil/),
      email: expect.stringMatching(/alamat email/),
    });
    expect(JSON.stringify(result)).not.toContain('server text');
    expect(result.fieldErrors.password).not.toMatch(/\d/);
  });
  it('400 TOO_LONG says the 72-byte limit', () => {
    expect(describe_({ status: 400, code: 'VALIDATION_FAILED', details: fieldErrors(['password', 'TOO_LONG']) }).fieldErrors.password).toMatch(/72 byte/);
  });
  it('400 without a field it knows gives a general text', () => {
    const result = describe_({ status: 400, code: 'VALIDATION_FAILED', details: fieldErrors([null, 'UNKNOWN_FIELD:role']) });
    expect(result).toMatchObject({ kind: 'fields', fieldErrors: {}, message: expect.stringMatching(/tidak diterima/) });
  });
  it('429 says when to try again when the server said how long, and when it did not', () => {
    const timed = describe_({ status: 429, code: 'TOO_MANY_REQUESTS', retryAfterSeconds: 90 });
    expect(timed).toMatchObject({ kind: 'rateLimited', retryAt: NOW + 90_000 });
    expect(timed.message).toMatch(/pukul 10\.01 WIB/);
    const untimed = describe_({ status: 429, code: 'TOO_MANY_REQUESTS' });
    expect(untimed).toMatchObject({ kind: 'rateLimited', retryAt: null });
    expect(untimed.message).toMatch(/Tunggu sebentar/);
  });
  it.each([500, 502, 503, 504, 599])('a %s, even with its own error envelope, is UNCERTAIN: the contract does not promise that nothing was created (REG-08)', (status) => {
    const result = describe_({ status, code: 'INTERNAL_ERROR' });
    expect(result).toMatchObject({ kind: 'uncertain', tone: 'warning', message: REGISTER_COPY.uncertain });
    expect(result.message).not.toMatch(/belum dibuat|tidak dibuat|gagal/i);
  });
  it('a 4xx the contract does not document is a plain failure, not uncertain (the server refused before doing anything)', () => {
    expect(describe_({ status: 403, code: 'FORBIDDEN' })).toMatchObject({ kind: 'failed' });
    expect(describe_({ status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' })).toMatchObject({ kind: 'failed' });
  });
  it('a user who left (aborted) shows nothing', () => {
    expect(describe_({ code: ERROR_CODES.REQUEST_ABORTED })).toMatchObject({ kind: 'aborted', message: null });
  });
  it('anything else is a general failure', () => {
    expect(describe_({ status: 418, code: 'TEAPOT' })).toMatchObject({ kind: 'failed', tone: 'error' });
    expect(describeRegisterFailure(new Error('boom'), NOW).kind).toBe('failed');
  });
});

describe('the handoff to the sign-in page', () => {
  it('carries a valid username and a notice for a created account', () => {
    expect(readRegistrationHandoff({ registered: true, username: 'budi.sim_01' })).toEqual({
      username: 'budi.sim_01',
      notice: expect.objectContaining({ tone: 'info', title: 'Akun Anda sudah dibuat' }),
    });
  });
  it('after an uncertain registration it warns and still carries the username', () => {
    const result = readRegistrationHandoff({ registered: false, username: 'budi.sim_01' });
    expect(result.notice).toMatchObject({ tone: 'warning', title: expect.stringMatching(/belum dapat dipastikan/) });
    expect(result.username).toBe('budi.sim_01');
  });
  it('drops a username that is not a valid username (it is text from the history entry)', () => {
    for (const username of ['<script>', 'Budi', 'a b', 'x'.repeat(60), 12, null, 'budi@x.co']) {
      expect(readRegistrationHandoff({ registered: true, username }).username).toBe('');
    }
  });
  it.each([null, undefined, 'text', 5, [], {}, { registered: 'yes' }, { username: 'budi_01' }])('is nothing for %j', (state) => {
    expect(readRegistrationHandoff(state)).toBeNull();
  });
  it('never carries anything but the username (no password, no token)', () => {
    const result = readRegistrationHandoff({ registered: true, username: 'budi_01', password: 'secret-value', accessToken: 't' });
    expect(JSON.stringify(result)).not.toMatch(/secret-value|accessToken/);
    expect(Object.keys(result).sort()).toEqual(['notice', 'username']);
  });
});
