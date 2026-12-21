// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { apiPath } from '../../mocks/http.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';
import { STAFF_ALL, STAFF_USERS } from '../../test/staffFixtures.js';

/**
 * Batch 21b: the staff foundation through the real route tree, the guards, the layout and the staff mock behind them: the menu and the pages follow the grants of the session, the landing page, the "Peran dan akses" page and the
 * unavailable "Log audit" page, the one read (what needs attention), a grant that changes, a session that is not fully verified, and sessions that change. The behaviour of the MOCK (not of the real backend).
 */
setupMockServer();
let calls;
const observe = ({ request }) => calls.push({ method: request.method, path: new URL(request.url).pathname.replace('/api/v1', '') });
const staffCalls = () => calls.filter((call) => call.path.startsWith('/staff'));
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
const nav = () => screen.getByRole('navigation', { name: 'Navigasi staf' });
const menu = () => within(nav()).getAllByRole('link').map((link) => link.textContent);
const heading = (name) => screen.findByRole('heading', { level: 1, name }, FIRST);

describe('the menu follows the grants of the session', () => {
  it.each([
    ['sinta_ops', ['Ringkasan', 'Dukungan', 'Log audit', 'Peran dan akses']],
    ['moderator_dina', ['Ringkasan', 'Moderasi', 'Log audit', 'Peran dan akses']],
    ['penerbit_hadi', ['Ringkasan', 'Penerbitan riset', 'Log audit', 'Peran dan akses']],
    ['ops_trading_aji', ['Ringkasan', 'Kontrol simulasi', 'Status layanan', 'Log audit', 'Peran dan akses']],
    ['ops_ai_maya', ['Ringkasan', 'Kontrol simulasi', 'Log audit', 'Peran dan akses']],
    ['ops_keamanan_tio', ['Ringkasan', 'Kontrol simulasi', 'Status layanan', 'Log audit', 'Peran dan akses']],
    ['admin_bayu', ['Ringkasan', 'Dukungan', 'Kontrol simulasi', 'Status layanan', 'Log audit', 'Peran dan akses']],
    ['staf_multi_sari', ['Ringkasan', 'Moderasi', 'Dukungan', 'Log audit', 'Peran dan akses']],
    ['staf_lain', ['Ringkasan', 'Log audit', 'Peran dan akses']],
    ['staf_semua_peran', ['Ringkasan', 'Moderasi', 'Dukungan', 'Penerbitan riset', 'Kontrol simulasi', 'Status layanan', 'Log audit', 'Peran dan akses']],
  ])('%s sees only what the grants open (ADMIN has no Moderasi and no Penerbitan riset)', async (username, expected) => {
    open('/staff', STAFF_USERS[username]);
    await heading('Ringkasan');
    expect(menu()).toEqual(expected);
    expect(screen.getByRole('link', { name: 'Panduan staf' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keluar' })).toBeEnabled();
  });

  it('the mobile menu button and the footer keep working with a filtered menu', async () => {
    open('/staff', STAFF_USERS.moderator_dina);
    await heading('Ringkasan');
    const button = screen.getByRole('button', { name: 'Menu' });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('link', { name: 'Moderasi' }));
    expect(currentLocation()).toBe('/staff/moderasi');
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('a direct address cannot bypass the grant', () => {
  it.each([
    ['sinta_ops', '/staff/moderasi'], ['sinta_ops', '/staff/riset'], ['sinta_ops', '/staff/status-layanan'], ['sinta_ops', '/staff/kontrol-simulasi'],
    ['admin_bayu', '/staff/moderasi'], ['admin_bayu', '/staff/riset'], ['moderator_dina', '/staff/dukungan'], ['penerbit_hadi', '/staff/status-layanan'], ['ops_ai_maya', '/staff/status-layanan'],
  ])('%s opening %s sees "no access" inside the layout, with the menu and the way back, and nothing is read', async (username, path) => {
    open(path, STAFF_USERS[username]);
    expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses ke halaman ini' }, FIRST)).toBeInTheDocument();
    expect(nav()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kembali ke Ringkasan' })).toHaveAttribute('href', '/staff');
    expect(document.body).not.toHaveTextContent(/sedang disiapkan/);
    expect(staffCalls()).toEqual([]);
  });

  it('a page the grant opens renders (here a placeholder of a later batch)', async () => {
    open('/staff/dukungan', STAFF_USERS.admin_bayu);
    expect(await heading('Dukungan')).toBeInTheDocument();
  });

  it('a customer cannot open the staff area at all', async () => {
    open('/staff', CUSTOMER);
    expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses' }, FIRST)).toBeInTheDocument();
    expect(staffCalls()).toEqual([]);
  });

  it('staff whose only grant has ended, or with none, are not let into the area', async () => {
    open('/staff', { ...STAFF_USERS.sinta_ops, staffRoles: [{ code: 'SUPPORT', expiresAt: '2020-01-01T00:00:00Z' }] });
    expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses' }, FIRST)).toBeInTheDocument();
  });

  it('a grant that is taken away while the page is open is followed at the next render (the profile of the session changes)', async () => {
    open('/staff/dukungan', STAFF_USERS.admin_bayu);
    await heading('Dukungan');
    act(() => { useAuthStore.setState((state) => ({ user: { ...state.user, staffRoles: [{ code: 'TRADING_OPS', expiresAt: null }] } })); });
    expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses ke halaman ini' })).toBeInTheDocument();
    expect(menu()).toEqual(['Ringkasan', 'Kontrol simulasi', 'Status layanan', 'Log audit', 'Peran dan akses']);
  });
});

describe('the landing page (FigCraft s59): cards of the grants, no invented figures, one honest read', () => {
  it('SUPPORT: only the Dukungan card, no status read, no figure anywhere', async () => {
    open('/staff', STAFF_USERS.sinta_ops);
    await heading('Ringkasan');
    const cards = [...screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).children]; // the cards (each one holds its own list of what can be done)
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Dukungan Nasabah']);
    expect(within(cards[0]).getByRole('link', { name: 'Buka Dukungan' })).toHaveAttribute('href', '/staff/dukungan');
    expect(document.querySelector('main').textContent).not.toMatch(/\d/);
    expect(staffCalls()).toEqual([]);
  });

  it('all seven grants: five cards in the order of the design, each with a link to its page; still no figure except the time of the one read', async () => {
    open('/staff', STAFF_ALL);
    await heading('Ringkasan');
    const cards = [...screen.getByRole('list', { name: 'Halaman yang dapat Anda buka' }).children]; // the cards (each one holds its own list of what can be done)
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Dukungan Nasabah', 'Moderasi Komunitas', 'Penerbitan Riset', 'Status Layanan', 'Kontrol Simulasi']);
    expect(cards.map((card) => within(card).getAllByRole('link')[0].getAttribute('href'))).toEqual(['/staff/dukungan', '/staff/moderasi', '/staff/riset', '/staff/status-layanan', '/staff/kontrol-simulasi']);
    for (const card of cards) expect(card.textContent).not.toMatch(/\d/);
  });

  it.each(['ops_trading_aji', 'ops_keamanan_tio', 'admin_bayu'])('%s: ONE read of GET /staff/ops/status, and the answer is said in words with a link to the page', async (username) => {
    open('/staff', STAFF_USERS[username]);
    expect(await screen.findByText(/Perlu perhatian: antrean kirim tertunda\. Per /, {}, FIRST)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lihat Status layanan' })).toHaveAttribute('href', '/staff/status-layanan');
    expect(staffCalls()).toEqual([{ method: 'GET', path: '/staff/ops/status' }]);
  });

  it('an empty list says that nothing needs attention (with the time), not a figure of the server', async () => {
    server.use(http.get(apiPath('/staff/ops/status'), () => HttpResponse.json({ asOf: '2026-12-13T03:15:00Z', attention: [] })));
    open('/staff', STAFF_USERS.admin_bayu);
    expect(await screen.findByText(/Tidak ada yang perlu perhatian per /, {}, FIRST)).toBeInTheDocument();
  });

  it('a grant that was taken away on the server (403 ROLE_REQUIRED) is said in words about the access, keeps the session, and "Coba lagi" asks again', async () => {
    const aji = STAFF_USERS.ops_trading_aji;
    mockAuth.setStaffGrantsForTests(aji.userId, []);
    open('/staff', aji);
    expect(await screen.findByText('Ringkasan perhatian tidak dapat dimuat', {}, FIRST)).toBeInTheDocument();
    expect(screen.getByText(/Peran Anda tidak lagi mengizinkan membaca data ini/)).toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(screen.queryByText('Sesi Anda berakhir')).not.toBeInTheDocument();
    mockAuth.setStaffGrantsForTests(aji.userId, [{ code: 'TRADING_OPS', expiresAt: null }]);
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText(/Perlu perhatian/, {}, FIRST)).toBeInTheDocument();
    expect(staffCalls()).toHaveLength(2);
  });

  it('a session that did not finish the code step (403 MFA_REQUIRED) is told so, and the server text never appears', async () => {
    const admin = STAFF_USERS.admin_bayu;
    const session = mockAuth.createSession({ userId: admin.userId, mfaVerified: false });
    renderApp('/staff', { user: admin, accessToken: mockAuth.issueAccessToken(session.sessionId).token });
    expect(await screen.findByText(/Langkah verifikasi kode belum selesai/, {}, FIRST)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('MFA_REQUIRED');
  });

  it('a 500 and an answer that is not the contract are an error with a retry; nothing is invented, and the cards stay', async () => {
    server.use(http.get(apiPath('/staff/ops/status'), () => HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'ORA-00600 secret', details: [] } }, { status: 500 }), { once: true }));
    open('/staff', STAFF_USERS.admin_bayu);
    expect(await screen.findByText('Ringkasan perhatian tidak dapat dimuat', {}, FIRST)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('ORA-00600');
    expect(screen.getByRole('link', { name: 'Buka Dukungan' })).toBeInTheDocument();
    server.use(http.get(apiPath('/staff/ops/status'), () => HttpResponse.json({ attention: 'x' })));
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    await waitFor(() => expect(screen.getByText('Ringkasan perhatian tidak dapat dimuat')).toBeInTheDocument());
    expect(screen.queryByText(/Perlu perhatian/)).not.toBeInTheDocument();
  });

  it('a staff member with only an unknown grant sees no card and is told so; the page for their access is one link away', async () => {
    open('/staff', STAFF_USERS.staf_lain);
    expect(await screen.findByText(/belum memiliki peran yang membuka halaman operasional/, {}, FIRST)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Halaman yang dapat Anda buka' })).not.toBeInTheDocument();
    expect(staffCalls()).toEqual([]);
  });
});

describe('"Peran dan akses" (FigCraft s64) is read only, and "Log audit" (s63) is not available', () => {
  it('shows who is signed in and the active grants in words with the pages they open; an unknown grant is "Peran lain" and opens nothing; no form, no role action', async () => {
    open('/staff/peran-akses', STAFF_USERS.staf_multi_sari);
    await heading('Peran dan akses');
    const roles = within(screen.getByRole('list', { name: 'Peran aktif' }));
    expect(roles.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['DukunganMembuka: Dukungan.', 'ModeratorMembuka: Moderasi.']);
    expect(screen.getByText('staf_multi_sari')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Administrasi peran' })).toBeInTheDocument();
    expect(screen.getByText('Belum tersedia')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryAllByRole('button')).toEqual([]);
    expect(within(screen.getByRole('main')).queryAllByRole('textbox')).toEqual([]);
    expect(document.querySelector('main').textContent).not.toContain('@'); // no e-mail address
    expect(staffCalls()).toEqual([]);
  });

  it('ADMIN is shown as Admin with ONLY the pages the server accepts it for', async () => {
    open('/staff/peran-akses', STAFF_USERS.admin_bayu);
    await heading('Peran dan akses');
    expect(screen.getByText('Membuka: Dukungan, Status layanan, Kontrol simulasi.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Moderasi, |Penerbitan riset\./);
  });

  it('an unknown grant is plain text with its code and opens nothing', async () => {
    open('/staff/peran-akses', STAFF_USERS.staf_lain);
    await heading('Peran dan akses');
    expect(screen.getByText(/Peran lain:/)).toHaveTextContent('Peran lain: COMPLIANCE');
    expect(screen.getByText('Peran ini tidak membuka halaman operasional di konsol ini.')).toBeInTheDocument();
  });

  it('Log audit shows no record, filter or action and asks the server for nothing', async () => {
    open('/staff/log-audit', STAFF_ALL);
    await heading('Log audit');
    expect(screen.getByText('Belum tersedia')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Log audit belum bisa dibaca dari konsol' })).toBeInTheDocument();
    const main = within(screen.getByRole('main'));
    expect(main.queryAllByRole('table')).toEqual([]);
    expect(main.queryAllByRole('combobox')).toEqual([]);
    expect(main.queryAllByRole('button')).toEqual([]);
    expect(staffCalls()).toEqual([]);
  });
});

describe('sessions: nothing of one staff member is there for the next', () => {
  it('staff A reads the status, the session becomes staff B (support only): the banner and the status card are gone, and nothing more is read', async () => {
    open('/staff', STAFF_USERS.admin_bayu);
    expect(await screen.findByText(/Perlu perhatian/, {}, FIRST)).toBeInTheDocument();
    const token = mockAuth.issueAccessToken(mockAuth.createSession({ userId: STAFF_USERS.sinta_ops.userId, mfaVerified: true }).sessionId).token;
    act(() => { useAuthStore.getState().clearSession(); useAuthStore.getState().setSession(sessionOf(STAFF_USERS.sinta_ops, { accessToken: token })); });
    await waitFor(() => expect(screen.queryByText(/Perlu perhatian/)).not.toBeInTheDocument());
    expect(menu()).toEqual(['Ringkasan', 'Dukungan', 'Log audit', 'Peran dan akses']);
    expect(screen.queryByRole('link', { name: 'Buka Status layanan' })).not.toBeInTheDocument();
    expect(staffCalls()).toHaveLength(1);
  });

  it('the answer of staff A arrives AFTER the session became staff B: it is dropped, B is shown nothing of it, and B (who may read) asks with B\'s own token', async () => {
    const seen = [];
    server.use(http.get(apiPath('/staff/ops/status'), async ({ request }) => {
      seen.push(request.headers.get('Authorization'));
      if (seen.length === 1) { await delay(250); return HttpResponse.json({ asOf: '2026-12-13T03:15:00Z', attention: ['POOL_FULL'] }); }
      return HttpResponse.json({ asOf: '2026-12-13T03:16:00Z', attention: [] });
    }));
    open('/staff', STAFF_USERS.admin_bayu);
    await waitFor(() => expect(seen).toHaveLength(1));
    const b = STAFF_USERS.ops_keamanan_tio;
    const token = mockAuth.issueAccessToken(mockAuth.createSession({ userId: b.userId, mfaVerified: true }).sessionId).token;
    act(() => { useAuthStore.getState().clearSession(); useAuthStore.getState().setSession(sessionOf(b, { accessToken: token })); });
    expect(await screen.findByText(/Tidak ada yang perlu perhatian/, {}, FIRST)).toBeInTheDocument();
    await act(async () => { await delay(400); });
    expect(screen.queryByText(/koneksi database penuh/)).not.toBeInTheDocument();
    expect(seen[1]).toBe(`Bearer ${token}`);
  });

  it('when the staff session ends nothing of it stays on the screen or in browser storage', async () => {
    open('/staff', STAFF_USERS.admin_bayu);
    await screen.findByText(/Perlu perhatian/, {}, FIRST);
    act(() => { useAuthStore.getState().clearSession(); });
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Navigasi staf' })).not.toBeInTheDocument());
    expect(document.body).not.toHaveTextContent(/Perlu perhatian|antrean kirim/);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/Perlu perhatian|antrean|admin_bayu|ADMIN/);
  });

  it('logout while the read is on the wire: the late answer is not drawn for anybody', async () => {
    server.use(http.get(apiPath('/staff/ops/status'), async () => { await delay(200); return HttpResponse.json({ asOf: '2026-12-13T03:15:00Z', attention: ['UNKNOWN_ORDERS'] }); }));
    open('/staff', STAFF_USERS.admin_bayu);
    await waitFor(() => expect(staffCalls()).toHaveLength(1));
    act(() => { useAuthStore.getState().clearSession(); });
    await act(async () => { await delay(350); });
    expect(document.body).not.toHaveTextContent(/order yang hasilnya belum pasti/);
  });
});
