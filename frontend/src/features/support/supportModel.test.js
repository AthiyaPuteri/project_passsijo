// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CATEGORY_LABEL, describeCase, describeCaseDetail, describeMessages, describeSupportError, displayText, isCaseMissing, STATUS_INFO } from './supportModel.js';
import { SUPPORT_CATEGORIES, SUPPORT_STATUSES } from '../../utils/supportContract.js';

const base = { caseId: 7, caseNumber: 'SUP-20261203-7KQ2MX', subject: 'Judul', category: 'TRADING', priority: 'NORMAL', status: 'OPEN', orderId: null, paperTransferId: null, openedAt: '2026-12-03T01:00:00Z', firstResponseDueAt: null, firstRespondedAt: null, resolvedAt: null };
const BIDI = [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069].map((code) => String.fromCharCode(code));
const ZERO_WIDTH = [0x200b, 0x200c, 0x200e, 0x200f, 0x2060, 0xfeff, 0x00ad].map((code) => String.fromCharCode(code));

describe('labels', () => {
  it('every category and every status of the contract has words in Indonesian; none is left to a fallback', () => {
    for (const category of SUPPORT_CATEGORIES) expect(CATEGORY_LABEL[category], category).toEqual(expect.any(String));
    for (const status of SUPPORT_STATUSES) expect(STATUS_INFO[status], status).toMatchObject({ label: expect.any(String), tone: expect.any(String), hint: expect.any(String) });
    expect(Object.keys(CATEGORY_LABEL).sort()).toEqual([...SUPPORT_CATEGORIES].sort());
    expect(Object.keys(STATUS_INFO).sort()).toEqual([...SUPPORT_STATUSES].sort());
  });

  it('OPEN and ASSIGNED are ongoing; RESOLVED and CLOSED are finished; the label differs from the machine value', () => {
    expect(['OPEN', 'ASSIGNED'].map((status) => describeCase({ ...base, status }).ongoing)).toEqual([true, true]);
    expect(['RESOLVED', 'CLOSED'].map((status) => describeCase({ ...base, status }).ongoing)).toEqual([false, false]);
    for (const status of SUPPORT_STATUSES) expect(describeCase({ ...base, status }).statusLabel).not.toBe(status);
  });

  it('a status the model does not know is worded as unknown and not as ongoing (it invents no transition)', () => {
    expect(describeCase({ ...base, status: 'ARCHIVED' })).toMatchObject({ statusLabel: 'Status tidak dikenal', ongoing: false });
  });
});

describe('describeCase / describeCaseDetail', () => {
  it('keeps what the contract gives and offers NO field a customer must not see', () => {
    const view = describeCase({ ...base, orderId: 9 });
    expect(view).toMatchObject({ id: 7, number: 'SUP-20261203-7KQ2MX', subject: 'Judul', categoryLabel: 'Order dan perdagangan', orderId: 9 });
    expect(Object.keys(view).join(' ')).not.toMatch(/staff|assign|internal|priority/i);
  });

  it('messages: who wrote it is a WORD ("Anda" / "Tim BIONS"), the order is the server\'s, nothing is reordered', () => {
    const messages = describeMessages([
      { messageId: 1, authorType: 'CUSTOMER', body: 'a', createdAt: '2026-12-03T01:00:00Z' },
      { messageId: 2, authorType: 'STAFF', body: 'b', createdAt: '2026-12-03T00:00:00Z' },
    ]);
    expect(messages.map((m) => [m.id, m.authorLabel, m.fromCustomer])).toEqual([[1, 'Anda', true], [2, 'Tim BIONS', false]]);
    expect(describeCaseDetail({ ...base, messages: [] }).messages).toEqual([]);
  });
});

describe('displayText: text is drawn as text, without the characters that disguise it', () => {
  it('removes bidirectional controls and invisible characters and keeps the visible text, line breaks and Unicode', () => {
    for (const char of [...BIDI, ...ZERO_WIDTH]) expect(displayText(`a${char}b`)).toBe('ab');
    expect(displayText(`evil${BIDI[4]}gpj.exe`)).toBe('evilgpj.exe');
    expect(displayText('Halo\r\nDunia\rBaris\ntiga')).toBe('Halo\nDunia\nBaris\ntiga');
    expect(displayText('Café 日本語 😀 مرحبا')).toBe('Café 日本語 😀 مرحبا');
  });
  it('leaves HTML, Markdown and URLs exactly as they are (nothing is interpreted or turned into a link)', () => {
    for (const text of ['<script>alert(1)</script>', '<b>x</b> &amp; <img src=x onerror=alert(1)>', '**tebal** [tautan](javascript:alert(1))', 'https://contoh.example/' + 'a'.repeat(300)]) expect(displayText(text)).toBe(text);
  });
});

describe('errors', () => {
  it('words that never repeat the server\'s text, and a 404 is "missing" without saying why', () => {
    expect(describeSupportError({ code: 'INVALID_RESPONSE' })).toMatch(/tidak dapat dibaca/);
    expect(describeSupportError({ status: 403 })).toMatch(/tidak dapat membuka/);
    expect(describeSupportError({ status: 429 })).toMatch(/Terlalu banyak/);
    expect(describeSupportError({ status: 500, message: 'ORA-00942 raw server text' })).not.toMatch(/ORA/);
    expect(isCaseMissing({ status: 404 })).toBe(true);
    expect(isCaseMissing({ status: 403 })).toBe(false);
    expect(isCaseMissing(null)).toBe(false);
  });
});
