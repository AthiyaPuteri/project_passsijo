// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { describeStatus } from '../profile/profileModel.js';
import { describeEmptyFeed, describeSent, describeUploadProblem, describeWritingProblem } from './communityModel.js';

const refusal = (fieldErrors) => ({ code: 'VALIDATION_FAILED', status: 400, details: { fieldErrors, values: {} } });

describe('describeWritingProblem', () => {
  it('says what is wrong at each field it knows, and never the text of the server', () => {
    expect(describeWritingProblem(refusal([{ field: 'symbols', message: 'No stock "X".' }, { field: 'title', message: 'secret' }]), 'post')).toEqual({
      symbols: 'Ada kode saham yang tidak dikenal. Periksa lagi penulisannya.',
      title: 'Judul tidak dapat dikirim. Perpendek atau ubah.',
    });
    expect(describeWritingProblem(refusal([{ field: 'expectedRevisionNo', message: 'secret' }, { field: '__proto__' }, { field: null }]), 'edit')).toEqual({ form: 'Perubahan belum tersimpan. Coba lagi sebentar lagi.' });
  });

  it('one code or topic of a list belongs to the field of that list', () => {
    expect(describeWritingProblem(refusal([{ field: 'symbols.1', message: 'secret' }, { field: 'topics.0', message: 'secret' }]), 'post')).toEqual({
      symbols: 'Ada kode saham yang tidak dikenal. Periksa lagi penulisannya.',
      topics: 'Ada topik yang sudah tidak tersedia. Pilih topik lain.',
    });
  });

  it('only a write that can not be repeated safely tells the customer to look first', () => {
    const lost = { code: 'NETWORK_ERROR', outcomeUncertain: true };
    expect(describeWritingProblem(lost, 'post').form).toMatch(/Periksa daftar postingan dulu.*dua kali/);
    expect(describeWritingProblem(lost, 'reply').form).toMatch(/Periksa daftar balasan dulu.*dua kali/);
    expect(describeWritingProblem(lost, 'edit').form).toMatch(/tidak akan menggandakannya/);
  });

  it.each([
    ['2026-12-12T03:00:00Z', 'Moderator membatasi akun Anda untuk menulis di komunitas sampai 12 Des 2026, 10.00 WIB'],
    [null, 'Moderator membatasi akun Anda untuk menulis di komunitas'],
    [undefined, 'Moderator membatasi akun Anda untuk menulis di komunitas'],
    ['besok', 'Moderator membatasi akun Anda untuk menulis di komunitas'],
  ])('a restriction until %s', (until, words) => {
    expect(describeWritingProblem({ code: 'COMMUNITY_RESTRICTED', details: { fieldErrors: [], values: { until } } }, 'post')).toEqual({ form: words });
  });

  it('an unknown failure has words for what was being written', () => {
    expect(describeWritingProblem(undefined, 'reply')).toEqual({ form: 'Balasan belum terkirim. Coba lagi sebentar lagi.' });
    expect(describeWritingProblem({ code: 'toString' }, 'post')).toEqual({ form: 'Postingan belum terkirim. Coba lagi sebentar lagi.' });
  });
});

describe('what became of it', () => {
  it('published and held, for each kind', () => {
    expect(describeSent({ status: 'PUBLISHED' }, 'reply')).toBe('Balasan Anda sudah terbit');
    expect(describeSent({ status: 'HELD_FOR_REVIEW' }, 'post')).toMatch(/^Postingan Anda menunggu pemeriksaan moderator/);
    expect(describeSent({ status: 'HELD_FOR_REVIEW' }, 'edit')).toMatch(/^Perubahan tersimpan dan menunggu/);
  });

  it('the writer is told about every state but a plain published one, with the reason of a moderator when there is one', () => {
    const post = (status, moderation = null, parentPostId = null) => describeStatus({ status, moderation, parentPostId });
    expect(post('PUBLISHED')).toBeNull();
    expect(post('PUBLISHED', { action: 'KEEP', reason: 'Aman.' })).toBeNull();
    expect(post('PUBLISHED', { action: 'WARN', reason: 'Jaga bahasa.' })).toBe('Moderator memberi peringatan untuk postingan ini. Alasan moderator: Jaga bahasa.');
    expect(post('HELD_FOR_REVIEW', { action: 'HIDE', reason: null })).toBe('Hanya Anda yang bisa melihat postingan ini sampai moderator selesai memeriksanya');
    expect(post('REMOVED', { action: 'REMOVE', reason: 'Spam.' }, 201)).toBe('Hanya Anda yang masih bisa melihat balasan ini. Isinya tidak dapat diubah lagi. Alasan moderator: Spam.');
  });

  it('an empty feed is explained by what was asked for', () => {
    expect(describeEmptyFeed({ scope: 'following', topic: null }).title).toMatch(/Anda ikuti/);
    expect(describeEmptyFeed({ scope: 'following', topic: 'x' }).title).toMatch(/pilihan ini/);
    expect(describeEmptyFeed({ scope: 'all', topic: null }).title).toBe('Belum ada postingan');
  });
});

describe('a picture', () => {
  it('an upload that failed is said in the words of the app, by its code', () => {
    expect(describeUploadProblem({ code: 'UPLOADS_DISABLED', status: 503, message: 'no scanner' })).toBe('Unggah gambar belum tersedia saat ini. Anda tetap bisa mengirim tanpa gambar.');
    expect(describeUploadProblem({ code: 'FILE_TOO_LARGE', status: 413 })).toBe('Gambar terlalu besar untuk server. Pilih gambar yang lebih kecil.');
    expect(describeUploadProblem({ code: 'FILE_TYPE_MISMATCH', status: 415 })).toBe('Isi file ini tidak cocok dengan jenis gambarnya. Pilih gambar lain.');
    expect(describeUploadProblem({ code: 'TOO_MANY_UPLOADS', status: 429 })).toMatch(/terlalu banyak file/);
    expect(describeUploadProblem({ code: 'NETWORK_ERROR', outcomeUncertain: true })).toBe('Gambar belum terunggah. Coba unggah lagi.');
    expect(describeUploadProblem(null)).toBe('Gambar belum terunggah. Coba unggah lagi.');
  });

  it('a picture that the post can not use is said at the picture', () => {
    const atPicture = { attachments: 'Gambar ini tidak dapat dipakai lagi. Hapus gambarnya, lalu pilih gambar lagi.' };
    for (const code of ['FILE_NOT_USABLE', 'FILE_ALREADY_USED', 'FILE_NOT_FOUND']) expect(describeWritingProblem({ code, status: 409 }, 'post')).toEqual(atPicture);
    expect(describeWritingProblem(refusal([{ field: 'attachments', message: 'secret' }]), 'edit')).toEqual(atPicture);
  });
});
