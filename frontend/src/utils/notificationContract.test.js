// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeNotification, normalizeNotificationPage } from './notificationContract.js';

const raw = (over = {}) => ({ notificationId: 5, type: 'ORDER_FILLED', category: 'ORDER', title: 'Order terisi', body: 'Isi', deepLink: '/orders/5', readAt: null, createdAt: '2026-12-10T07:00:00Z', ...over });
const page = (data, over = {}) => ({ data, page: 1, pageSize: 10, total: data.length, unreadCount: data.filter((item) => item.readAt === null).length, ...over });

describe('normalizeNotification', () => {
  it('reads the Notification schema; a missing deepLink or readAt is null', () => {
    expect(normalizeNotification(raw())).toEqual(raw());
    expect(normalizeNotification({ ...raw(), deepLink: undefined, readAt: undefined }).deepLink).toBeNull();
    expect(normalizeNotification(raw({ readAt: '2026-12-10T08:00:00Z' })).readAt).toBe('2026-12-10T08:00:00Z');
  });
  it('keeps text as text: markup is kept as the characters it is (React escapes it), never parsed', () => {
    expect(normalizeNotification(raw({ title: '<img src=x onerror=alert(1)>', body: '<script>x</script>' })).title).toBe('<img src=x onerror=alert(1)>');
  });
  it.each([
    ['an id that is text', raw({ notificationId: '5' })],
    ['an id that is zero', raw({ notificationId: 0 })],
    ['a category outside the contract', raw({ category: 'PROMO' })],
    ['an empty title', raw({ title: '' })],
    ['a title that is not text', raw({ title: 5 })],
    ['a body that is not text', raw({ body: null })],
    ['a deepLink that is not text', raw({ deepLink: 5 })],
    ['a readAt that is not a time', raw({ readAt: 'yesterday' })],
    ['a createdAt that is missing', raw({ createdAt: undefined })],
    ['a type that is empty', raw({ type: '' })],
    ['something that is not an object', 'x'],
  ])('refuses %s', (_name, bad) => {
    expect(() => normalizeNotification(bad)).toThrow(TypeError);
  });
});

describe('normalizeNotificationPage', () => {
  it('reads a page with the server\'s unread count of ALL notifications (it may be more than the page shows)', () => {
    const answer = normalizeNotificationPage(page([raw({ notificationId: 1 })], { total: 25, unreadCount: 12 }));
    expect(answer).toMatchObject({ page: 1, pageSize: 10, total: 25, unreadCount: 12 });
    expect(answer.items).toHaveLength(1);
  });
  it.each([
    ['a body that is not a page', { data: 'x' }],
    ['a page below 1', page([], { page: 0 })],
    ['a pageSize over 100', page([], { pageSize: 101 })],
    ['a negative total', page([], { total: -1 })],
    ['an unread count that is missing', { data: [], page: 1, pageSize: 10, total: 0 }],
    ['an unread count that is text', page([], { unreadCount: '3' })],
    ['more unread than total', page([], { total: 1, unreadCount: 2 })],
    ['a notification listed twice', page([raw(), raw()])],
    ['more rows than the page size', page([raw({ notificationId: 1 }), raw({ notificationId: 2 })], { pageSize: 1 })],
    ['a bad notification inside', page([raw(), raw({ notificationId: 6, category: 'X' })])],
  ])('refuses %s as a whole', (_name, body) => {
    expect(() => normalizeNotificationPage(body)).toThrow(TypeError);
  });
});
