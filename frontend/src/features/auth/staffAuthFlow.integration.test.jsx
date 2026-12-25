// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE } from '../../mocks/auth/credentials.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { createFakeLockManager, installLocks } from '../../test/fakeLocks.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';

/** The Staff look of /login and /verify-device (UX-1B.2) through the REAL route tree and the auth mock: presentation only, same requests, same security. */
setupMockServer();

let restoreLocks;
let requests;
const observe = ({ request }) => { requests.push({ path: new URL(request.url).pathname, method: request.method, body: null }); };
const hits = (path) => requests.filter((request) => request.path === path);
const store = () => useAuthStore.getState();
const boxes = () => screen.getAllByLabelText(/^Digit \d dari 6$/);
const STAFF_LOGIN = '/login?next=%2Fstaff';

beforeEach(() => {
  resetAuthStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  localStorage.clear();
  restoreLocks = installLocks(createFakeLockManager());
  requests = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  restoreLocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

async function signIn(user, username, password = MOCK_ONLY_SIGN_IN_PHRASE) {
  await user.type(screen.getByLabelText(/Nama pengguna/), username);
  await user.type(screen.getByLabelText(/^Sandi/), password);
  await user.click(screen.getByRole('button', { name: 'Masuk' }));
}
async function enterCode(user, code = MOCK_ONLY_VERIFICATION_CODE) {
  await user.click(boxes()[0]);
  await user.paste(code);
  await user.click(screen.getByRole('button', { name: 'Verifikasi' }));
}

describe('which visitors get the Staff look (navigation intent, never the account)', () => {
  it('/login?next=/staff: the Staff top bar, the Staff card, no registration link, no customer picture', () => {
    renderApp(STAFF_LOGIN, { status: 'anonymous' });
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk konsol staf' })).toBeInTheDocument();
    const header = within(screen.getByRole('banner'));
    expect(header.getByText('Konsol staf')).toBeInTheDocument();
    expect(header.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Daftar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Latihan investasi saham/ })).not.toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('BIONS adalah tempat latihan'); // the simulation strip stays
    expect(screen.getByRole('contentinfo')).toHaveTextContent('Tidak terhubung ke bursa');
    expect(screen.getByLabelText(/Nama pengguna/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
  });

  it.each([
    ['plain /login', '/login'],
    ['a customer target', '/login?next=%2Fapp%2Forders'],
    ['an external address', '/login?next=https%3A%2F%2Fevil.example%2Fstaff'],
    ['a staff path that is not on the allowlist', '/login?next=%2Fstaff%2Ftidak-ada'],
    ['another parameter name', '/login?redirect=%2Fstaff'],
  ])('%s: the default sign-in page, exactly as before', (_label, path) => {
    renderApp(path, { status: 'anonymous' });
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Daftar' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('img', { name: /Latihan investasi saham/ })).toBeInTheDocument();
    expect(screen.queryByText('Konsol staf')).not.toBeInTheDocument();
  });

  it('the Staff look is only on the sign-in pages: /register stays the customer page', () => {
    renderApp('/register?next=%2Fstaff', { status: 'anonymous' });
    expect(screen.queryByText('Konsol staf')).not.toBeInTheDocument();
  });
});

describe('Staff sign-in still goes through the code (no bypass)', () => {
  it('password, then the code screen in the Staff look with ?next kept, then /staff; the same four requests as before', async () => {
    const user = userEvent.setup();
    renderApp(STAFF_LOGIN, { status: 'anonymous' });
    await signIn(user, 'sinta_ops');
    expect(await screen.findByText(/Akun staf memerlukan kode dari email/)).toBeInTheDocument();
    expect(currentLocation()).toBe('/verify-device?next=%2Fstaff');
    expect(within(screen.getByRole('banner')).getByText('Konsol staf')).toBeInTheDocument();
    expect(store().status).toBe('verificationRequired');
    expect(store().accessToken).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Navigasi staf' })).not.toBeInTheDocument();
    await enterCode(user);
    await waitFor(() => expect(currentLocation()).toBe('/staff'));
    expect(store().user).toMatchObject({ role: 'STAFF' });
    expect(hits('/api/v1/auth/login')).toHaveLength(1);
    expect(hits('/api/v1/auth/login/verify')).toHaveLength(1);
    expect(requests.every((request) => !/resend|code\/send/i.test(request.path))).toBe(true);
  });

  it('a wrong code in the Staff look: the server count, still on the code screen, no session', async () => {
    const user = userEvent.setup();
    renderApp(STAFF_LOGIN, { status: 'anonymous' });
    await signIn(user, 'sinta_ops');
    await screen.findByText(/Akun staf memerlukan kode dari email/);
    await enterCode(user, '000000');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Kode salah. Periksa kode di email Anda.');
    expect(alert).toHaveClass('bg-orange-soft');
    expect(screen.getByText(/Sisa percobaan: \d\./)).toBeInTheDocument();
    expect(store().accessToken).toBeNull();
    expect(currentLocation()).toBe('/verify-device?next=%2Fstaff');
    expect(screen.queryByRole('button', { name: /kirim ulang|resend/i })).not.toBeInTheDocument();
  });

  it('"Masuk lagi" goes back to the password step and the Staff look is still there', async () => {
    const user = userEvent.setup();
    renderApp(STAFF_LOGIN, { status: 'anonymous' });
    await signIn(user, 'sinta_ops');
    await screen.findByText(/Akun staf memerlukan kode dari email/);
    await user.click(screen.getByRole('link', { name: 'Masuk lagi' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Masuk konsol staf' })).toBeInTheDocument();
    expect(currentLocation()).toBe('/login?next=%2Fstaff');
    expect(store().challenge).toBeNull(); // leaving the code screen forgets the challenge, as before
  });

  it('a customer who comes with ?next=/staff gets the Staff look, but ends in the customer area: the account decides, not the look', async () => {
    const user = userEvent.setup();
    renderApp(STAFF_LOGIN, { status: 'anonymous' });
    await signIn(user, 'raka_demo');
    await waitFor(() => expect(currentLocation()).toBe('/app'));
    expect(store().user).toMatchObject({ role: 'CUSTOMER' });
    expect(screen.queryByRole('navigation', { name: 'Navigasi staf' })).not.toBeInTheDocument();
  });

  it('the refused-credentials words are identical for a staff name, a customer name and an unknown name', async () => {
    const texts = [];
    for (const name of ['sinta_ops', 'raka_demo', 'tidak_ada_orang_ini']) {
      const user = userEvent.setup();
      const { unmount } = renderApp(STAFF_LOGIN, { status: 'anonymous' });
      await signIn(user, name, 'sandi-yang-salah');
      texts.push((await screen.findByRole('alert')).textContent);
      expect(currentLocation()).toBe(STAFF_LOGIN);
      unmount();
    }
    expect(new Set(texts)).toEqual(new Set(['Nama pengguna atau sandi tidak cocok.']));
  });

  it('a service failure keeps the typed name and does not retry by itself', async () => {
    server.use(http.post('*/api/v1/auth/login', () => HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'server text' } }, { status: 500 })));
    const user = userEvent.setup();
    renderApp(STAFF_LOGIN, { status: 'anonymous' });
    await signIn(user, 'sinta_ops');
    expect(await screen.findByRole('alert')).not.toHaveTextContent('server text');
    expect(screen.getByLabelText(/Nama pengguna/)).toHaveValue('sinta_ops');
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    expect(hits('/api/v1/auth/login')).toHaveLength(1);
  });
});

describe('the default code screen is unchanged', () => {
  it('a customer on a new device: the default card, "Ganti akun" in the header, the old words', async () => {
    const user = userEvent.setup();
    renderApp('/login', { status: 'anonymous' });
    await signIn(user, 'pengguna_baru');
    await screen.findByText(/Anda masuk dari perangkat baru/);
    expect(screen.getByRole('link', { name: 'Ganti akun' })).toBeInTheDocument();
    expect(screen.getByText(/Tidak bisa membuka email ini\?/)).toBeInTheDocument();
    expect(screen.queryByText('Konsol staf')).not.toBeInTheDocument();
  });

  it('/verify-device without a challenge, with ?next=/staff: the Staff "can not continue" screen leads back to the Staff sign-in', () => {
    renderApp('/verify-device?next=%2Fstaff', { status: 'anonymous' });
    expect(screen.getByRole('heading', { level: 1, name: 'Verifikasi tidak dapat dilanjutkan' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Masuk lagi' })).toHaveAttribute('href', '/login?next=%2Fstaff');
  });
});
