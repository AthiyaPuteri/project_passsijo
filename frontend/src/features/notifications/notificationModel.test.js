// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { badgeText, describeNotification, describeWriteError, stateIn } from './notificationModel.js';

const raw = (over = {}) => ({ notificationId: 5, type: 'ORDER_FILLED', category: 'ORDER', title: 'Order terisi', body: 'Isi', deepLink: '/orders/5', readAt: null, createdAt: '2026-12-10T07:00:00Z', ...over });

describe('describeNotification', () => {
  it('words the category, marks unread by readAt, and resolves the link to an internal page', () => {
    expect(describeNotification(raw())).toMatchObject({ id: 5, categoryLabel: 'Order', unread: true, destination: { to: '/app/orders/5', label: 'Buka order' }, hadLink: true });
    expect(describeNotification(raw({ readAt: '2026-12-10T08:00:00Z' })).unread).toBe(false);
  });
  it('a link the app may not open is no destination but is remembered, so the screen can say so; no link is no destination and no note', () => {
    expect(describeNotification(raw({ deepLink: 'https://evil.test' }))).toMatchObject({ destination: null, hadLink: true });
    expect(describeNotification(raw({ deepLink: '/accounts/1' }))).toMatchObject({ destination: null, hadLink: true });
    expect(describeNotification(raw({ deepLink: null }))).toMatchObject({ destination: null, hadLink: false });
  });
});

describe('stateIn (what a read-back proves about an unanswered write)', () => {
  it('is read, unread, absent or unknown', () => {
    const items = [raw({ notificationId: 1, readAt: '2026-12-10T08:00:00Z' }), raw({ notificationId: 2 })];
    expect(stateIn(items, 1)).toBe('read');
    expect(stateIn(items, 2)).toBe('unread');
    expect(stateIn(items, 3)).toBe('absent');
    expect(stateIn(null, 1)).toBe('unknown');
  });
});

describe('describeWriteError and badgeText', () => {
  it.each([
    [{ code: 'NOTIFICATION_NOT_FOUND', status: 404 }, 'read', 'tidak ditemukan'],
    [{ code: 'TOKEN_EXPIRED', status: 401 }, 'read', 'ulangi'],
    [{ code: 'INVALID_RESPONSE' }, 'readAll', 'tidak dapat dibaca'],
    [{ status: 429 }, 'read', 'Terlalu banyak'],
    [{ status: 403 }, 'read', 'tidak diizinkan'],
    [{ status: 500 }, 'read', 'ditandai dibaca'],
    [{ status: 500 }, 'readAll', 'semua'],
  ])('%j (%s) says "%s", never the server\'s own text', (error, kind, word) => {
    expect(describeWriteError({ ...error, message: 'raw SQL text' }, kind)).toContain(word);
    expect(describeWriteError({ ...error, message: 'raw SQL text' }, kind)).not.toMatch(/SQL/);
  });
  it('the badge says the number up to 99, then 99+', () => {
    expect([1, 9, 99, 100, 5000].map(badgeText)).toEqual(['1', '9', '99', '99+', '99+']);
  });
});
