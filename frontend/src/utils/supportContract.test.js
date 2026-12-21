// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isOpenCaseBody, isReplyBody, MESSAGE_LIMITS, normalizeSupportCase, normalizeSupportCaseDetail, normalizeSupportCasePage, SUBJECT_LIMITS, SUPPORT_CUSTOMER_CATEGORIES, supportTextProblem, supportTextSize } from './supportContract.js';

const good = (extra = {}) => ({ caseId: 3, caseNumber: 'SUP-20261203-7KQ2MX', subject: 'Order saya belum terisi', category: 'TRADING', priority: 'NORMAL', status: 'OPEN', orderId: 1234, paperTransferId: null, openedAt: '2026-12-03T01:00:00Z', firstResponseDueAt: '2026-12-04T01:00:00Z', firstRespondedAt: null, resolvedAt: null, ...extra });
const message = (extra = {}) => ({ messageId: 1, authorType: 'CUSTOMER', body: 'Halo', createdAt: '2026-12-03T01:00:00Z', ...extra });

describe('normalizeSupportCase (OpenAPI schema SupportCase)', () => {
  it('keeps exactly the contract fields and drops everything else (staff names, assignee, internal deadlines, SLA)', () => {
    const answer = normalizeSupportCase(good({ assignedTo: { userId: 9, username: 'sinta' }, customer: { userId: 1 }, resolutionDueAt: '2026-12-08T00:00:00Z', slaPolicyVersion: 'SIM-SLA-1', messages: [message()] }));
    expect(Object.keys(answer).sort()).toEqual(['caseId', 'caseNumber', 'category', 'firstRespondedAt', 'firstResponseDueAt', 'openedAt', 'orderId', 'paperTransferId', 'priority', 'resolvedAt', 'status', 'subject']);
    expect(answer).not.toHaveProperty('messages'); // a list item carries none
  });

  it.each([
    ['caseId', 0], ['caseId', '3'], ['caseId', 1.5], ['caseId', 2 ** 60], ['caseNumber', ''], ['caseNumber', 7], ['subject', ''], ['subject', 'x'.repeat(401)],
    ['category', 'BILLING'], ['category', 'trading'], ['priority', 'CRITICAL'], ['status', 'PENDING'], ['status', 'open'], ['orderId', 0], ['orderId', '5'], ['paperTransferId', -1], ['openedAt', 'kemarin'], ['openedAt', undefined], ['resolvedAt', 'nanti'],
  ])('a case with %s = %j is unreadable (a TypeError, never a guess)', (field, value) => {
    expect(() => normalizeSupportCase(good({ [field]: value }))).toThrow(TypeError);
  });

  it.each(['OPEN', 'ASSIGNED', 'RESOLVED', 'CLOSED'])('status %s is a contract value', (status) => {
    expect(normalizeSupportCase(good({ status })).status).toBe(status);
  });

  it('APPEAL is a category a customer can READ (it is only not one they may choose); null and a missing optional field are null', () => {
    expect(normalizeSupportCase(good({ category: 'APPEAL', orderId: undefined })).orderId).toBeNull();
  });

  it.each([null, [], 'case', 5])('%j is not a case', (value) => expect(() => normalizeSupportCase(value)).toThrow(TypeError));
});

describe('normalizeSupportCaseDetail (a single case, with messages, oldest first)', () => {
  it('requires the messages and keeps only authorType, body, time and id', () => {
    const answer = normalizeSupportCaseDetail(good({ messages: [message({ authorUsername: 'sinta', visibility: 'CUSTOMER' }), message({ messageId: 2, authorType: 'STAFF' })] }));
    expect(answer.messages).toEqual([message(), message({ messageId: 2, authorType: 'STAFF' })]);
    expect(() => normalizeSupportCaseDetail(good())).toThrow(TypeError);
    expect(() => normalizeSupportCaseDetail(good({ messages: 'x' }))).toThrow(TypeError);
  });

  it('a message that is not for the customer (visibility INTERNAL) is never kept, even if an answer carried it', () => {
    const answer = normalizeSupportCaseDetail(good({ messages: [message({ visibility: 'INTERNAL', body: 'catatan staf' }), message({ messageId: 2 })] }));
    expect(answer.messages.map((item) => item.messageId)).toEqual([2]);
    expect(JSON.stringify(answer)).not.toContain('catatan staf');
  });

  it.each([
    [{ messageId: 0 }], [{ authorType: 'SYSTEM' }], [{ authorType: 'customer' }], [{ body: '' }], [{ body: 5 }], [{ body: 'x'.repeat(4001) }], [{ createdAt: 'x' }],
  ])('a message %j is unreadable', (extra) => {
    expect(() => normalizeSupportCaseDetail(good({ messages: [message(extra)] }))).toThrow(TypeError);
  });

  it('a message listed twice is unreadable; HTML-looking text is kept AS TEXT, unchanged', () => {
    expect(() => normalizeSupportCaseDetail(good({ messages: [message(), message()] }))).toThrow(TypeError);
    const html = '<script>alert(1)</script><b>tebal</b>';
    expect(normalizeSupportCaseDetail(good({ messages: [message({ body: html })] })).messages[0].body).toBe(html);
  });
});

describe('normalizeSupportCasePage ({ data, page, pageSize, total })', () => {
  const page = (extra = {}) => ({ data: [good()], page: 1, pageSize: 10, total: 1, ...extra });
  it('reads a page and keeps the server\'s total', () => {
    expect(normalizeSupportCasePage(page({ total: 57 }))).toMatchObject({ page: 1, pageSize: 10, total: 57, items: [{ caseId: 3 }] });
    expect(normalizeSupportCasePage(page({ data: [], total: 0 })).items).toEqual([]);
  });
  it.each([
    [{ data: 'x' }], [{ data: undefined }], [{ page: 0 }], [{ page: 1.5 }], [{ pageSize: 0 }], [{ pageSize: 101 }], [{ total: -1 }], [{ total: '1' }], [{ pageSize: 1, data: [good(), good({ caseId: 4 })] }], [{ data: [good(), good()] }],
  ])('a page %j is unreadable', (extra) => {
    expect(() => normalizeSupportCasePage(page(extra))).toThrow(TypeError);
  });
  it.each([null, [], 'x'])('%j is not a page', (value) => expect(() => normalizeSupportCasePage(value)).toThrow(TypeError));
});

describe('the request bodies of the two writes (Batch 19c)', () => {
  const open = (extra = {}) => ({ subject: 'Order saya belum terisi', category: 'TRADING', message: 'Kenapa order saya belum terisi?', ...extra });
  it('open: exactly subject, category, message; the topic is one of the SEVEN (not APPEAL); limits 5..400 and 1..4000', () => {
    expect(isOpenCaseBody(open())).toBe(true);
    for (const category of SUPPORT_CUSTOMER_CATEGORIES) expect(isOpenCaseBody(open({ category }))).toBe(true);
    expect(SUPPORT_CUSTOMER_CATEGORIES).toHaveLength(7);
    for (const bad of [open({ category: 'APPEAL' }), open({ category: 'trading' }), open({ category: '' }), open({ subject: 'abcd' }), open({ subject: 'x'.repeat(401) }), open({ message: '' }), open({ message: '   ' }), open({ message: 'x'.repeat(4001) }), open({ orderId: 5 }), open({ paperTransferId: 5 }), open({ extra: 1 }), { subject: 'abcde', category: 'OTHER' }, null, [], 'x']) expect(isOpenCaseBody(bad), JSON.stringify(bad)?.slice(0, 40)).toBe(false);
    expect(isOpenCaseBody(open({ subject: 'x'.repeat(400), message: 'y'.repeat(4000) }))).toBe(true);
  });
  it('reply: exactly body, 1..4000', () => {
    expect(isReplyBody({ body: 'Halo' })).toBe(true);
    for (const bad of [{ body: '' }, { body: '  \n ' }, { body: 'x'.repeat(4001) }, { body: 'a', extra: 1 }, {}, { body: 5 }, null]) expect(isReplyBody(bad)).toBe(false);
  });
  it('the size is measured like the server does (cleaned, in characters AND bytes): an emoji is 4 bytes, invisible characters and edge spaces do not count', () => {
    expect(supportTextSize('  halo  ')).toEqual({ chars: 4, bytes: 4 });
    expect(supportTextSize('😀')).toEqual({ chars: 1, bytes: 4 });
    expect(supportTextSize(`a${String.fromCharCode(0x202e)}${String.fromCharCode(0x200b)}b`)).toEqual({ chars: 2, bytes: 2 });
    expect(supportTextSize('a\r\nb')).toEqual({ chars: 3, bytes: 3 });
    expect(supportTextProblem('😀'.repeat(1001), MESSAGE_LIMITS)).toBe('long'); // 4004 bytes
    expect(supportTextProblem('😀'.repeat(1000), MESSAGE_LIMITS)).toBeNull();
    expect(supportTextProblem('abcd', SUBJECT_LIMITS)).toBe('short');
  });
  it('the check never changes the text (it only measures)', () => {
    const typed = '  Halo\r\n\r\n\r\n\r\nDunia  ';
    isReplyBody({ body: typed });
    expect(typed).toBe('  Halo\r\n\r\n\r\n\r\nDunia  ');
  });
});
