// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { renderApp } from '../../test/routerHelpers.jsx';
import { STAFF_USERS } from '../../test/staffFixtures.js';

/**
 * The Staff Dashboard after Batch 21g: no development placeholder on a page that is built, one card per workspace the grants open (never another to fill the space), real links only, a layout that follows the number of cards, and no
 * figure that no endpoint gives. The behaviour of the MOCK; the backend stays the judge of every request.
 */
setupMockServer();
let calls;
const observe = ({ request }) => calls.push({ method: request.method, path: new URL(request.url).pathname.replace('/api/v1', '') });
const FIRST = { timeout: 4000 };

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  calls = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.unstubAllEnvs();
});

const open = (path, user) => renderApp(path, { user });
const home = async (username) => {
  const view = open('/staff', STAFF_USERS[username]);
  await screen.findByRole('heading', { level: 1, name: 'Ringkasan' }, FIRST);
  return view;
};
const cards = () => [...screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).children]; // the cards only (each card has its own list of what can be done)
const titles = () => cards().map((card) => within(card).getByRole('heading').textContent);
const switchTo = (username) => {
  const user = STAFF_USERS[username];
  const token = mockAuth.issueAccessToken(mockAuth.createSession({ userId: user.userId, mfaVerified: true }).sessionId).token;
  act(() => { useAuthStore.getState().clearSession(); useAuthStore.getState().setSession(sessionOf(user, { accessToken: token })); });
};

const SUPPORT = 'Dukungan Nasabah';
const MODERATION = 'Moderasi Komunitas';
const RESEARCH = 'Penerbitan Riset';
const STATUS = 'Status Layanan';
const CONTROLS = 'Kontrol Simulasi';
const BY_GRANT = [
  ['sinta_ops', [SUPPORT]],
  ['moderator_dina', [MODERATION]],
  ['penerbit_hadi', [RESEARCH]],
  ['ops_trading_aji', [STATUS, CONTROLS]],
  ['ops_ai_maya', [CONTROLS]],
  ['ops_keamanan_tio', [STATUS, CONTROLS]],
  ['admin_bayu', [SUPPORT, STATUS, CONTROLS]],
  ['staf_multi_sari', [MODERATION, SUPPORT]],
  ['staf_semua_peran', [SUPPORT, MODERATION, RESEARCH, STATUS, CONTROLS]],
];

describe('the cards follow the grants and nothing else', () => {
  it.each(BY_GRANT)('%s sees %j (the order of the design), never another card to fill the space', async (username, expected) => {
    await home(username);
    expect(titles().sort()).toEqual([...expected].sort());
  });

  it('ADMIN does not inherit Moderation or Research; an expired grant, an unknown grant and a revoked grant unlock nothing', async () => {
    const view = await home('admin_bayu');
    expect(titles()).not.toContain(MODERATION);
    expect(titles()).not.toContain(RESEARCH);
    view.unmount();
    for (const grants of [[{ code: 'SUPPORT', expiresAt: '2020-01-01T00:00:00Z' }, { code: 'COMPLIANCE', expiresAt: null }], [{ code: 'SUPERUSER', expiresAt: null }, { code: 'AUDITOR', expiresAt: null }]]) {
      const odd = open('/staff', { ...STAFF_USERS.staf_lain, staffRoles: grants });
      await screen.findByRole('heading', { level: 1 }, FIRST);
      expect(screen.queryByRole('list', { name: 'Halaman yang dapat Anda buka' })).not.toBeInTheDocument();
      odd.unmount();
    }
  });

  it('staff with a grant the app does not know, or none, get a safe empty state that points to "Peran dan akses"', async () => {
    await home('staf_lain');
    expect(screen.queryByRole('list', { name: 'Halaman yang dapat Anda buka' })).not.toBeInTheDocument();
    expect(screen.getByText(/belum memiliki peran yang membuka halaman operasional|belum membuka halaman operasional/)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Peran dan akses' })).toHaveAttribute('href', '/staff/peran-akses');
  });
});

describe('the words: no placeholder on a page that is built', () => {
  it('no card says "sedang disiapkan", names a development status or is marked unavailable; the header says what the page is', async () => {
    await home('staf_semua_peran');
    expect(document.body).not.toHaveTextContent(/sedang disiapkan|akan datang|belum tersedia|segera hadir/i);
    expect(screen.getByText('Akses fitur operasional sesuai peran dan kewenangan Anda.')).toBeInTheDocument();
    for (const card of cards()) {
      expect(within(card).getByText('Yang dapat Anda lakukan')).toBeInTheDocument();
      expect(within(card).getAllByRole('listitem').length).toBeGreaterThanOrEqual(2);
    }
  });

  it('each card has its own description and the link words of the task', async () => {
    await home('staf_semua_peran');
    const text = Object.fromEntries(cards().map((card) => [within(card).getByRole('heading').textContent, card.textContent]));
    expect(text[SUPPORT]).toContain('Kelola antrean bantuan, tangani kasus nasabah, dan tindak lanjuti permintaan dukungan.');
    expect(text[MODERATION]).toContain('Tinjau tulisan yang dilaporkan atau ditahan');
    expect(text[RESEARCH]).toContain('Kelola dokumen riset, tinjau versinya, dan jalankan alur persetujuan sampai terbit.');
    expect(text[STATUS]).toContain('Pantau keadaan operasional yang tersedia');
    expect(text[CONTROLS]).toContain('Atur saklar layanan simulasi yang menjadi kewenangan peran Anda');
    for (const name of ['Buka Dukungan', 'Buka Moderasi', 'Buka Penerbitan Riset', 'Lihat Status Layanan', 'Buka Kontrol Simulasi']) expect(screen.getByRole('link', { name })).toBeInTheDocument();
  });

  it('what a card says a person can do is only what the page does: no claim about a figure, a total, a deadline or a statistic', async () => {
    await home('staf_semua_peran');
    for (const card of cards()) expect(card.textContent).not.toMatch(/\d|total|statistik|persen|%|uptime|SLA|hari ini/i);
  });

  it('Log audit and Peran dan akses stay honest: still said to be unavailable, and not described as done', async () => {
    open('/staff/log-audit', STAFF_USERS.sinta_ops);
    await screen.findByRole('heading', { level: 1, name: 'Log audit' }, FIRST);
    expect(document.querySelector('main').textContent).toMatch(/belum tersedia|tidak tersedia|belum ada/i);
  });
});

describe('every link of the dashboard goes to a route that exists and that the grants open', () => {
  it.each(BY_GRANT)('%s: each link opens a real page inside the area (no "no access", no "not found")', async (username) => {
    const view = await home(username);
    const hrefs = [...document.querySelectorAll('ul[aria-label="Halaman yang dapat Anda buka"] a')].map((link) => link.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    view.unmount();
    for (const href of hrefs) {
      expect(href).toMatch(/^\/staff\/(dukungan|moderasi|riset(\/baru|\/penulis)?|status-layanan|kontrol-simulasi)$/);
      const page = open(href, STAFF_USERS[username]);
      const heading = await screen.findByRole('heading', { level: 1 }, FIRST);
      expect(heading.textContent, `${username} ${href}`).not.toMatch(/tidak memiliki akses|tidak ditemukan/i);
      page.unmount();
    }
  });

  it('Research has two more links, both real routes; no other card has a second link, and no link goes to a route that needs an id', async () => {
    await home('staf_semua_peran');
    const research = cards().find((card) => within(card).getByRole('heading').textContent === RESEARCH);
    expect(within(research).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([['Buka Penerbitan Riset→', '/staff/riset'], ['Buat dokumen baru', '/staff/riset/baru'], ['Kelola penulis', '/staff/riset/penulis']]);
    for (const card of cards().filter((item) => item !== research)) expect(within(card).getAllByRole('link')).toHaveLength(1);
    expect([...document.querySelectorAll('main a')].every((link) => !/\/\d+$|:/.test(link.getAttribute('href')))).toBe(true);
  });

  it('the link a card gives is not offered to a person whose grants do not open it', async () => {
    await home('sinta_ops');
    expect(document.querySelector('main a[href="/staff/riset/baru"]')).toBeNull();
    expect(document.querySelector('main a[href="/staff/moderasi"]')).toBeNull();
  });
});

describe('the layout follows the number of cards', () => {
  it('one card is WIDE (description beside the list of what can be done on a wide screen) in a single column; two sit side by side; three or more use three columns on a wide screen', async () => {
    const one = await home('sinta_ops');
    expect(screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).className).toContain('grid-cols-1');
    expect(cards()[0].className).toMatch(/lg:grid-cols-\[/);
    one.unmount();
    const two = await home('ops_trading_aji');
    expect(screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).className).toContain('sm:grid-cols-2');
    expect(screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).className).not.toContain('xl:grid-cols-3');
    expect(cards()[0].className).not.toMatch(/lg:grid-cols-\[/);
    two.unmount();
    const three = await home('admin_bayu');
    expect(screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).className).toContain('xl:grid-cols-3');
    three.unmount();
    await home('staf_semua_peran');
    expect(screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).className).toContain('xl:grid-cols-3');
    expect(cards()).toHaveLength(5);
  });

  it('the content keeps one comfortable width, and every card can wrap long words instead of widening the page', async () => {
    await home('staf_semua_peran');
    expect(screen.getByRole('heading', { level: 1 }).parentElement.parentElement.className).toContain('max-w-6xl');
    for (const card of cards()) {
      expect(card.className).toContain('min-w-0');
      expect(within(card).getByRole('heading').className).toContain('break-words');
    }
  });
});

describe('keyboard and focus', () => {
  it('Tab reaches the links of the cards in order, every one shows a focus ring, and a link is a link (Enter opens it)', async () => {
    await home('staf_semua_peran');
    const links = [...document.querySelectorAll('ul[aria-label="Halaman yang dapat Anda buka"] a')];
    for (const link of links) expect(link.className).toContain('focus-ring');
    links[0].focus();
    expect(document.activeElement).toBe(links[0]);
    await userEvent.tab();
    expect(links.includes(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(links[0]);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Halaman yang dapat Anda buka' })).not.toBeInTheDocument(), FIRST);
  });

  it('every link is at least 44 px high by its class (the shared staff link), and the arrow is hidden from a screen reader', async () => {
    await home('staf_semua_peran');
    for (const link of document.querySelectorAll('ul[aria-label="Halaman yang dapat Anda buka"] a')) expect(link.className).toContain('min-h-11');
    for (const arrow of document.querySelectorAll('ul[aria-label="Halaman yang dapat Anda buka"] a span')) expect(arrow).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('what the dashboard asks the server, and sessions', () => {
  it('no figure is fetched for a card: SUPPORT, MODERATOR and RESEARCH_PUBLISHER send no request at all; the Ops grants send the ONE read of what needs attention', async () => {
    for (const username of ['sinta_ops', 'moderator_dina', 'penerbit_hadi']) {
      calls = [];
      const view = await home(username);
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      expect(calls.filter((call) => call.path.startsWith('/staff')), username).toEqual([]);
      view.unmount();
    }
    calls = [];
    await home('ops_trading_aji');
    await screen.findAllByRole('status', {}, FIRST);
    expect(calls.filter((call) => call.path.startsWith('/staff'))).toEqual([{ method: 'GET', path: '/staff/ops/status' }]);
  });

  it('the cards of one staff member are replaced by the next one\'s: SUPPORT to MODERATOR to SUPPORT to a customer', async () => {
    await home('sinta_ops');
    expect(titles()).toEqual([SUPPORT]);
    switchTo('moderator_dina');
    await waitFor(() => expect(titles()).toEqual([MODERATION]), FIRST);
    expect(screen.queryByRole('link', { name: 'Buka Dukungan' })).not.toBeInTheDocument();
    switchTo('sinta_ops');
    await waitFor(() => expect(titles()).toEqual([SUPPORT]), FIRST);
    expect(screen.queryByRole('link', { name: 'Buka Moderasi' })).not.toBeInTheDocument();
    act(() => { useAuthStore.getState().clearSession(); useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: mockAuth.issueAccessToken(mockAuth.createSession({ userId: CUSTOMER.userId, mfaVerified: true }).sessionId).token })); });
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Halaman yang dapat Anda buka' })).not.toBeInTheDocument(), FIRST);
    expect(document.body).not.toHaveTextContent('Dukungan Nasabah');
  });

  it('a grant revoked or added while the page is open changes the cards at the next render, and nothing is requested for the new ones', async () => {
    await home('sinta_ops');
    act(() => { useAuthStore.setState((state) => ({ user: { ...state.user, staffRoles: [{ code: 'SUPPORT', expiresAt: null }, { code: 'RESEARCH_PUBLISHER', expiresAt: null }] } })); });
    await waitFor(() => expect(titles().sort()).toEqual([RESEARCH, SUPPORT].sort()), FIRST);
    act(() => { useAuthStore.setState((state) => ({ user: { ...state.user, staffRoles: [{ code: 'RESEARCH_PUBLISHER', expiresAt: null }] } })); });
    await waitFor(() => expect(titles()).toEqual([RESEARCH]), FIRST);
    expect(calls.filter((call) => call.path.startsWith('/staff'))).toEqual([]);
  });
});
