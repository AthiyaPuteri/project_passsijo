// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { describeNotification } from './notificationModel.js';
import { NotificationItem } from './NotificationItem.jsx';
import { NotificationPanel } from './NotificationPanel.jsx';
import { NotificationsPage } from './NotificationsPage.jsx';

const raw = (over = {}) => ({ notificationId: 1, type: 'ORDER_FILLED', category: 'ORDER', title: 'Order terisi', body: 'Isi pesan', deepLink: '/orders/7', readAt: null, createdAt: '2026-12-10T07:00:00Z', ...over });
const items = (...list) => list.map((over) => describeNotification(raw(over)));
const ready = (rows, over = {}) => ({ status: 'ready', stale: false, error: null, retry: vi.fn(), retrying: false, unreadCount: rows.filter((r) => r.unread).length, data: { rows, page: 1, pageCount: 1, total: rows.length, from: 1, to: rows.length }, ...over });
const view = (list, over = {}) => ({ list, busy: null, notice: null, onDismissNotice: vi.fn(), onRecheck: vi.fn(), onMarkRead: vi.fn(), onMarkAllRead: vi.fn(), ...over });
const page = (v, over = {}) => ({ view: v, unreadOnly: false, onFilterChange: vi.fn(), onPageChange: vi.fn(), ...over });

describe('NotificationItem (presentation)', () => {
  it('unread and read differ in words, not only colour; the link is the resolved internal page', () => {
    const [unread, read] = items({ notificationId: 1 }, { notificationId: 2, title: 'Sudah', readAt: '2026-12-10T08:00:00Z' });
    render(<ul><NotificationItem item={unread} busy={false} onMarkRead={vi.fn()} /><NotificationItem item={read} busy={false} onMarkRead={vi.fn()} /></ul>);
    const a = screen.getByRole('article', { name: 'Belum dibaca: Order terisi' });
    expect(within(a).getByText('Belum dibaca')).toBeInTheDocument();
    expect(within(a).getByRole('link', { name: 'Buka order: Order terisi' })).toHaveAttribute('href', '/app/orders/7');
    const b = screen.getByRole('article', { name: 'Sudah' });
    expect(within(b).getByText('Sudah dibaca')).toBeInTheDocument();
    expect(within(b).queryByRole('button')).toBeNull();
  });

  it('"Tandai dibaca" has a name that says which notification, calls only its callback, and waits while a write runs', async () => {
    const [item] = items({});
    const onMarkRead = vi.fn();
    const { rerender } = render(<ul><NotificationItem item={item} busy={false} onMarkRead={onMarkRead} /></ul>);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tandai dibaca: Order terisi' }));
    expect(onMarkRead).toHaveBeenCalledWith(item);
    rerender(<ul><NotificationItem item={item} busy onMarkRead={onMarkRead} /></ul>);
    expect(screen.getByRole('button', { name: 'Tandai dibaca: Order terisi' })).toBeDisabled();
  });

  it('a link the app may not open is words, never a link; a notification with no link has neither', () => {
    const [bad, none] = items({ deepLink: 'javascript:alert(1)' }, { notificationId: 2, deepLink: null });
    render(<ul><NotificationItem item={bad} busy={false} onMarkRead={vi.fn()} /><NotificationItem item={none} busy={false} onMarkRead={vi.fn()} /></ul>);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getAllByText('Tujuan tidak tersedia di aplikasi ini.')).toHaveLength(1);
  });

  it('draws markup as text', () => {
    const [item] = items({ title: '<b>x</b>', body: '<i>y</i>', deepLink: null });
    render(<ul><NotificationItem item={item} busy={false} onMarkRead={vi.fn()} /></ul>);
    expect(screen.getByText('<b>x</b>')).toBeInTheDocument();
    expect(document.querySelector('b, i')).toBeNull();
  });
});

describe('NotificationPanel (presentation)', () => {
  const actions = (over = {}) => ({ busy: null, notice: null, onDismissNotice: vi.fn(), onRecheck: vi.fn(), onMarkRead: vi.fn(), onMarkAllRead: vi.fn(), ...over });
  const section = (over = {}) => ({ status: 'ready', items: items({}), unreadCount: 1, stale: false, retry: vi.fn(), retrying: false, ...over });

  it('offers "Tandai semua dibaca" only for a server count above 0, and never for an unknown count', async () => {
    const a = actions();
    const { rerender } = render(<NotificationPanel section={section()} actions={a} onNavigate={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tandai semua dibaca' }));
    expect(a.onMarkAllRead).toHaveBeenCalledTimes(1);
    for (const unreadCount of [0, null]) {
      rerender(<NotificationPanel section={section({ unreadCount })} actions={a} onNavigate={vi.fn()} />);
      expect(screen.queryByRole('button', { name: 'Tandai semua dibaca' })).toBeNull();
    }
  });

  it('loading, error (one retry, no raw text), empty, and an uncertain notice with a manual check', async () => {
    const a = actions({ notice: { tone: 'uncertain', text: 'Belum dapat dipastikan.', recheck: true } });
    const { rerender } = render(<NotificationPanel section={section({ status: 'loading', items: [], unreadCount: null })} actions={a} onNavigate={vi.fn()} />);
    expect(screen.getByText('Memuat notifikasi…')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(a.onRecheck).toHaveBeenCalled();
    const retry = vi.fn();
    rerender(<NotificationPanel section={section({ status: 'error', items: [], unreadCount: null, error: { requestId: 'r-2' }, retry })} actions={actions()} onNavigate={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Kode referensi: r-2');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(retry).toHaveBeenCalled();
    rerender(<NotificationPanel section={section({ status: 'empty', items: [], unreadCount: 0 })} actions={actions()} onNavigate={vi.fn()} />);
    expect(screen.getByText('Belum ada notifikasi.')).toBeInTheDocument();
  });

  it('always has the way to the full page, and following it calls onNavigate', async () => {
    const onNavigate = vi.fn();
    render(<NotificationPanel section={section()} actions={actions()} onNavigate={onNavigate} />);
    const link = screen.getByRole('link', { name: 'Lihat semua notifikasi' });
    expect(link).toHaveAttribute('href', '/app/notifications');
    link.addEventListener('click', (event) => event.preventDefault());
    await userEvent.setup().click(link);
    expect(onNavigate).toHaveBeenCalled();
  });
});

describe('NotificationsPage (presentation: derived from s44 and s24; draws what it is given)', () => {
  it('draws the heading, the tabs with the server\'s count, the list, and the paging line', () => {
    render(<NotificationsPage {...page(view(ready(items({}, { notificationId: 2, readAt: '2026-12-10T08:00:00Z' }))))} />);
    expect(screen.getByRole('heading', { name: 'Notifikasi', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Belum dibaca (1)' })).toBeInTheDocument();
    expect(screen.getByText('Semua', { selector: '[aria-current="true"]' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText('Menampilkan 1–2 dari 2 notifikasi, halaman 1 dari 1')).toBeInTheDocument();
  });

  it('the tabs, the paging and "Tandai semua dibaca" call back; while a write runs the buttons wait', async () => {
    const rows = items({});
    const p = page(view({ ...ready(rows), data: { rows, page: 2, pageCount: 3, total: 25, from: 11, to: 11 } }));
    const { rerender } = render(<NotificationsPage {...p} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Belum dibaca (1)' }));
    expect(p.onFilterChange).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(p.onPageChange).toHaveBeenCalledWith(3);
    await user.click(screen.getByRole('button', { name: 'Tandai semua dibaca' }));
    expect(p.view.onMarkAllRead).toHaveBeenCalled();
    rerender(<NotificationsPage {...page(view(ready(rows), { busy: { kind: 'read', notificationId: 1 } }))} />);
    expect(screen.getByRole('button', { name: 'Tandai semua dibaca' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tandai dibaca: Order terisi' })).toBeDisabled();
  });

  it('loading, error, the empty states and the invalid-filter note', async () => {
    const { rerender } = render(<NotificationsPage {...page(view({ status: 'loading', data: null, unreadCount: null }))} />);
    expect(screen.getByText('Memuat notifikasi…')).toBeInTheDocument();
    const retry = vi.fn();
    rerender(<NotificationsPage {...page(view({ status: 'error', data: null, unreadCount: null, error: { requestId: 'r-3' }, errorMessage: 'Data belum dapat dimuat.', retry, retrying: false }))} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(retry).toHaveBeenCalled();
    const p = page(view({ status: 'empty', reason: 'filtered', data: { rows: [], page: 1, pageCount: 1, total: 0, from: 0, to: 0 }, unreadCount: 0, error: null, retry: vi.fn(), retrying: false }), { unreadOnly: true, invalidFilter: true });
    rerender(<NotificationsPage {...p} />);
    expect(screen.getByText('Tidak ada notifikasi yang belum dibaca.')).toBeInTheDocument();
    expect(screen.getByText(/Filter pada alamat tidak dikenal/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tampilkan semua notifikasi' }));
    expect(p.onFilterChange).toHaveBeenCalledWith(false);
  });

  it('says in words that the write succeeded or is uncertain; "Belum pasti" has a manual check', async () => {
    const rows = items({});
    const v = view(ready(rows), { notice: { tone: 'uncertain', text: 'Belum dapat dipastikan.', recheck: true } });
    const { rerender } = render(<NotificationsPage {...page(v)} />);
    await userEvent.setup().click(within(screen.getByRole('alert')).getByRole('button', { name: 'Periksa lagi' }));
    expect(v.onRecheck).toHaveBeenCalled();
    rerender(<NotificationsPage {...page(view(ready(rows), { notice: { tone: 'success', text: 'Selesai.', recheck: false } }))} />);
    expect(screen.getAllByRole('status').some((node) => node.textContent.startsWith('Berhasil: Selesai.'))).toBe(true);
  });
});
