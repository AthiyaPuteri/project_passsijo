// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { resetScenario } from '../../mocks/scenarios.js';
import { server } from '../../mocks/server.js';
import { UNRESOLVED_TRANSFERS_KEY } from '../../services/unresolvedOrderStore.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { usePreferencesStore } from '../../stores/usePreferencesStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';
import { resetTransferForTests } from './useTransfer.js';

/**
 * "Dana virtual" (/app/funding) through the real route, the hooks, the guarded transport and the demo mock API (mocks/transferWrites.js). The demo run 2 starts with Rp4.992.500,00 settled and Rp3.427.155,50 withdrawable.
 */
setupMockServer();

let posts;
let checks; // the receipts that were asked for
const observe = ({ request }) => {
  const { pathname, search } = new URL(request.url);
  if (request.method === 'POST' && /\/transfers$/.test(pathname)) posts.push({ key: request.headers.get('Idempotency-Key'), body: request.clone().json() });
  if (/\/requests\//.test(pathname)) checks.push(pathname.split('/').pop() + search);
};

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetScenario();
  resetTransferForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  posts = [];
  checks = [];
  sessionStorage.clear();
  server.events.on('request:start', observe);
});
afterEach(() => {
  sessionStorage.clear();
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  usePreferencesStore.getState().setPreferences({ language: 'id' });
  vi.unstubAllEnvs();
});

const balance = () => within(screen.getByRole('region', { name: 'Saldo kas' }));
const history = () => within(screen.getByRole('region', { name: 'Riwayat dana' }));
const amount = () => screen.getByRole('textbox', { name: /Jumlah \(Rp\)/ });
const REVIEW = { 'Tambah dana virtual': 'Tinjau tambah dana', 'Tarik dana virtual': 'Tinjau tarik dana' };
/** The review, the second consent, then the send button. */
const agreeAndSend = async (user, name) => {
  await user.click(screen.getByRole('button', { name: REVIEW[name] }));
  const review = within(screen.getByRole('dialog', { name: REVIEW[name] }));
  expect(review.getByRole('button', { name })).toBeDisabled();
  await user.click(review.getByRole('checkbox', { name: /^Saya setuju/ }));
  await user.click(review.getByRole('button', { name }));
};
const ready = async () => {
  await screen.findByText('Rp4.992.500,00', {}, { timeout: 3000 });
  await screen.findByText('Belum ada tambah atau tarik dana di run ini');
};

describe('switched off (the default)', () => {
  it('shows the balance and the history, says it is off, and posts nothing', async () => {
    const user = userEvent.setup();
    renderApp('/app/funding', { user: CUSTOMER });
    expect(screen.getByRole('heading', { level: 1, name: 'Dana virtual' })).toBeInTheDocument();
    await ready();
    expect(screen.getByText('Tambah dan tarik dana dimatikan di versi ini')).toBeInTheDocument();
    expect(amount()).toBeDisabled();
    const review = screen.getByRole('button', { name: 'Tinjau tambah dana' });
    expect(review).toBeDisabled();
    await user.click(review);
    expect(posts).toEqual([]);
  });
});

describe('switched on (VITE_ENABLE_TRANSFERS=true)', () => {
  beforeEach(() => vi.stubEnv('VITE_ENABLE_TRANSFERS', 'true'));

  it('a top-up completes, the balance and the history are read again, and the field is emptied', async () => {
    const user = userEvent.setup();
    renderApp('/app/funding', { user: CUSTOMER });
    await ready();
    await user.click(screen.getByRole('button', { name: 'Rp1.000.000' }));
    expect(screen.getByText('Setelah ditambah, kas settle menjadi Rp5.992.500,00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tinjau tambah dana' }));
    const review = screen.getByRole('dialog', { name: 'Tinjau tambah dana' });
    expect(review).toHaveTextContent(/JumlahRp1\.000\.000,00.*Kas sekarangRp4\.992\.500,00.*Kas setelahnyaRp5\.992\.500,00/);
    expect(within(review).getByRole('checkbox')).toHaveAccessibleName('Saya setuju menambah Rp1.000.000,00 uang virtual');
    await user.click(within(review).getByRole('button', { name: 'Ubah jumlah' }));
    expect(amount()).toHaveValue('1.000.000');
    await agreeAndSend(user, 'Tambah dana virtual');
    expect(await screen.findByText('Dana virtual Rp1.000.000,00 sudah ditambahkan')).toBeInTheDocument();
    await waitFor(() => expect(balance().getByText('Rp5.992.500,00')).toBeInTheDocument());
    const rows = await history().findAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/Tambah dana.*Rp1\.000\.000,00.*Selesai/);
    expect(amount()).toHaveValue('');
    expect(posts).toHaveLength(1);
    expect(await posts[0].body).toEqual({ paperRunId: 2, direction: 'TOP_UP', amount: '1000000.00' });
  });

  it('"Tarik dana" from the address opens a withdrawal; more than the withdrawable cash is caught before sending', async () => {
    const user = userEvent.setup();
    renderApp('/app/funding?direction=WITHDRAW', { user: CUSTOMER });
    await ready();
    expect(screen.getByRole('radio', { name: 'Tarik dana' })).toBeChecked();
    await user.type(amount(), '5.000.000');
    await user.click(screen.getByRole('button', { name: 'Tinjau tarik dana' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Lebih besar dari yang bisa ditarik (Rp3.427.155,50)')).toBeInTheDocument();
    expect(posts).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Semua' }));
    expect(amount()).toHaveValue('3.427.155,50');
    await agreeAndSend(user, 'Tarik dana virtual');
    expect(await screen.findByText('Dana virtual Rp3.427.155,50 sudah ditarik')).toBeInTheDocument();
    await waitFor(() => expect(balance().getAllByText('Rp0,00').length).toBeGreaterThan(0));
    await user.click(screen.getByRole('radio', { name: 'Tambah dana' }));
    expect(currentLocation()).toBe('/app/funding');
  });

  it('a top-up above the daily limit is refused with the limit in words, and listed as refused', async () => {
    const user = userEvent.setup();
    renderApp('/app/funding', { user: CUSTOMER });
    await ready();
    await user.type(amount(), '100.000.001');
    await agreeAndSend(user, 'Tambah dana virtual');
    expect(await screen.findByText('Melebihi batas tambah dana per hari (Rp100.000.000,00). Hari ini sudah ditambah Rp0,00.')).toBeInTheDocument();
    const rows = await history().findAllByRole('listitem');
    expect(rows[0]).toHaveTextContent(/Melebihi batas per hari.*Ditolak/);
    expect(balance().getByText('Rp4.992.500,00')).toBeInTheDocument();
  });

  it('a lost answer is uncertain; "Kirim ulang" sends the SAME intent with the SAME key, so the money moves once', async () => {
    const user = userEvent.setup();
    server.use(http.post('*/api/v1/accounts/:accountId/transfers', () => HttpResponse.json({ error: { code: 'INTERNAL', message: 'x', details: [], requestId: 'r-1' } }, { status: 502 }), { once: true }));
    renderApp('/app/funding', { user: CUSTOMER });
    await ready();
    await user.type(amount(), '250.000');
    await agreeAndSend(user, 'Tambah dana virtual');
    expect(await screen.findByText(/belum pasti dananya sudah berpindah/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kirim ulang' }));
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan')).toBeInTheDocument();
    expect(posts).toHaveLength(2);
    expect(posts[1].key).toBe(posts[0].key);
    expect(await history().findAllByRole('listitem')).toHaveLength(1);
    expect(amount()).toHaveValue(''); // the amount is spent: one more click sends nothing
  });

  it('keeps the key when "Kirim ulang" only finds an expired sign-in', async () => {
    const user = userEvent.setup();
    const refuse = (status, code) => http.post('*/api/v1/accounts/:accountId/transfers', () => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r-1' } }, { status }), { once: true });
    server.use(refuse(502, 'INTERNAL'), refuse(401, 'TOKEN_EXPIRED'));
    renderApp('/app/funding', { user: CUSTOMER });
    await ready();
    await user.type(amount(), '250.000');
    await agreeAndSend(user, 'Tambah dana virtual');
    await user.click(await screen.findByRole('button', { name: 'Kirim ulang' }));
    await waitFor(() => expect(posts).toHaveLength(2));
    await user.click(await screen.findByRole('button', { name: 'Kirim ulang' }));
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan')).toBeInTheDocument();
    expect(new Set(posts.map((post) => post.key)).size).toBe(1);
  });

  /** The server did (or refused) the transfer, but its answer does not arrive. */
  const loseAnswer = () => server.use(http.post('*/api/v1/accounts/:accountId/transfers', async ({ request }) => {
    await fetch(new Request(request.url, { method: 'POST', headers: request.headers, body: await request.clone().text() }));
    return HttpResponse.json({ error: { code: 'INTERNAL', message: 'x', details: [], requestId: 'r-1' } }, { status: 502 });
  }, { once: true }));
  /** The request never reached the server. */
  const loseRequest = () => server.use(http.post('*/api/v1/accounts/:accountId/transfers', () => HttpResponse.error(), { once: true }));
  const noted = () => JSON.parse(sessionStorage.getItem(UNRESOLVED_TRANSFERS_KEY) ?? '[]');
  async function sendAndLose(user, text = '250.000') {
    const view = renderApp('/app/funding', { user: CUSTOMER });
    await ready();
    await user.type(amount(), text);
    await agreeAndSend(user, 'Tambah dana virtual');
    await screen.findByText(/belum pasti dananya sudah berpindah/);
    return view;
  }
  const reload = (view) => {
    view.unmount();
    resetTransferForTests();
    renderApp('/app/funding', { user: CUSTOMER });
  };

  it('while a transfer is unresolved nothing else can be sent: the form is closed, the notice says which one and can not be closed', async () => {
    const user = userEvent.setup();
    loseRequest();
    await sendAndLose(user);
    expect(screen.getByText('Tambah dana Rp250.000,00')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tutup' })).toBeNull();
    expect(amount()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tinjau tambah dana' })).toBeDisabled();
    expect(screen.getByText('Selesaikan dulu pemindahan di atas')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Tarik dana' }));
    expect(amount()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Kirim ulang' }));
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan')).toBeInTheDocument();
    await waitFor(() => expect(amount()).toBeEnabled());
    expect(await posts[1].body).toEqual(await posts[0].body);
    expect(posts[1].key).toBe(posts[0].key);
    expect(noted()).toEqual([]);
  });

  it('leaving the page and coming back looks the receipt up: the first send did go through, and nothing is sent again', async () => {
    const user = userEvent.setup();
    loseAnswer();
    await sendAndLose(user);
    await user.click(screen.getAllByRole('link', { name: 'Portofolio' })[0]);
    await waitFor(() => expect(currentLocation()).toBe('/app/portfolio'));
    await user.click((await screen.findAllByRole('link', { name: 'Tambah dana virtual' }, { timeout: 3000 }))[0]);
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(checks).toEqual([`${posts[0].key}?operation=TOP_UP`]);
    expect(await history().findAllByRole('listitem')).toHaveLength(1);
    expect(new Set(posts.map((post) => post.key)).size).toBe(1);
    await waitFor(() => expect(amount()).toBeEnabled());
  });

  it('a reload keeps it; the receipt says it went through, and the form opens again', async () => {
    const user = userEvent.setup();
    loseAnswer();
    const view = await sendAndLose(user);
    expect(noted()).toMatchObject([{ key: posts[0].key, request: { direction: 'TOP_UP', amount: '250000.00' }, userId: CUSTOMER.userId }]);
    const sent = posts.length;
    reload(view);
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(posts).toHaveLength(sent);
    expect(noted()).toEqual([]);
    await waitFor(() => expect(amount()).toBeEnabled());
  });

  it('a reload without a receipt (404): still unresolved, and "Kirim ulang" uses the SAME key', async () => {
    const user = userEvent.setup();
    loseRequest();
    const view = await sendAndLose(user);
    reload(view);
    expect(await screen.findByText(/Server belum menerima pemindahan ini/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(checks).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Kirim ulang' }));
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan')).toBeInTheDocument();
    expect(posts.map((post) => post.key)).toEqual([posts[0].key, posts[0].key]);
  });

  it('a transfer that the server never received can be let go of, after a check, and another one sent', async () => {
    const user = userEvent.setup();
    loseRequest();
    await sendAndLose(user);
    expect(screen.queryByRole('button', { name: 'Lepaskan' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Periksa status' }));
    await user.click(await screen.findByRole('button', { name: 'Lepaskan' }));
    expect(await screen.findByText(/Pemindahan dilepas/)).toBeInTheDocument();
    expect(checks).toHaveLength(2); // asked once more before letting go
    expect(noted()).toEqual([]);
    await waitFor(() => expect(amount()).toBeEnabled());
    expect(new Set(posts.map((post) => post.key)).size).toBe(1);
  });

  it('letting go finds that the first send went through after all: it says so and forgets nothing', async () => {
    const user = userEvent.setup();
    loseAnswer();
    await sendAndLose(user);
    server.use(http.get('*/api/v1/requests/:key', () => HttpResponse.json({ error: { code: 'REQUEST_NOT_FOUND', message: 'x', requestId: 'r-1' } }, { status: 404 }), { once: true })); // still being handled
    await user.click(screen.getByRole('button', { name: 'Periksa status' }));
    await user.click(await screen.findByRole('button', { name: 'Lepaskan' }));
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan')).toBeInTheDocument();
    expect(noted()).toEqual([]);
  });

  it('a status that can not be read does not offer to let go', async () => {
    const user = userEvent.setup();
    loseRequest();
    await sendAndLose(user);
    server.use(http.get('*/api/v1/requests/:key', () => HttpResponse.html('<h1>404</h1>', { status: 404 }), { once: true }));
    await user.click(screen.getByRole('button', { name: 'Periksa status' }));
    expect(await screen.findByText(/Status belum bisa dibaca/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lepaskan' })).toBeNull();
    expect(noted()).toHaveLength(1);
  });

  it('a note that is older than six hours: says that the result is not known, and the form is open', async () => {
    const user = userEvent.setup();
    loseAnswer();
    const view = await sendAndLose(user);
    sessionStorage.setItem(UNRESOLVED_TRANSFERS_KEY, JSON.stringify(noted().map((note) => ({ ...note, savedAt: note.savedAt - 7 * 60 * 60 * 1000 }))));
    reload(view);
    expect(await screen.findByText(/pemindahan Anda sebelumnya tidak sempat dipastikan/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(checks).toEqual([]);
    await waitFor(() => expect(amount()).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(screen.queryByText(/tidak sempat dipastikan/)).toBeNull();
  });

  it('a receipt that says the server refused it: in words, and another amount may be sent', async () => {
    const user = userEvent.setup();
    loseAnswer();
    const view = await sendAndLose(user, '100.000.001');
    reload(view);
    expect(await screen.findByText('Melebihi batas tambah dana per hari', {}, { timeout: 3000 })).toBeInTheDocument();
    await waitFor(() => expect(amount()).toBeEnabled());
    expect(noted()).toEqual([]);
  });

  it.each([
    ['429', () => HttpResponse.json({ error: { code: 'RATE_LIMITED', message: 'x', details: [], requestId: 'r-1' } }, { status: 429 })],
    ['the 403 page of a web filter', () => HttpResponse.html('<h1>Forbidden</h1>', { status: 403 })],
  ])('a resend that only meets %s stays unresolved with its key: it says nothing about the first send', async (_name, reply) => {
    const user = userEvent.setup();
    loseRequest();
    await sendAndLose(user);
    server.use(http.post('*/api/v1/accounts/:accountId/transfers', reply, { once: true }));
    await user.click(screen.getByRole('button', { name: 'Kirim ulang' }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(await screen.findByText(/belum pasti dananya sudah berpindah/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Dana tidak berpindah');
    await user.click(screen.getByRole('button', { name: 'Kirim ulang' }));
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan')).toBeInTheDocument();
    expect(new Set(posts.map((post) => post.key)).size).toBe(1);
  });

  it('an explicit sign-out forgets the note; a session that merely ended keeps it for the same customer', async () => {
    const user = userEvent.setup();
    loseRequest();
    await sendAndLose(user);
    const { generation, endSession, setSession } = useAuthStore.getState();
    act(() => { endSession('SESSION_EXPIRED', generation); });
    expect(noted()).toHaveLength(1);
    act(() => { setSession(sessionOf(CUSTOMER)); });
    act(() => { useAuthStore.getState().endSession('SIGN_OUT_UNCONFIRMED', useAuthStore.getState().generation); });
    expect(noted()).toEqual([]);
  });

  it('every review asks for the consent again, and Enter in the form only opens the review', async () => {
    const user = userEvent.setup();
    renderApp('/app/funding', { user: CUSTOMER });
    await ready();
    await user.type(amount(), '250.000{Enter}');
    await user.click(screen.getByRole('checkbox'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.type(amount(), '{Enter}');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(posts).toEqual([]);
  });

  it('the review stays while a transfer is being sent, also for the back button and Escape; then the back button leaves the page', async () => {
    const user = userEvent.setup();
    let answer;
    const gate = new Promise((resolve) => { answer = resolve; });
    server.use(http.post('*/api/v1/accounts/:accountId/transfers', async () => { await gate; }, { once: true })); // then the demo server answers
    const { router } = renderApp('/app/portfolio', { user: CUSTOMER });
    await user.click((await screen.findAllByRole('link', { name: 'Tambah dana virtual' }, { timeout: 3000 }))[0]);
    await ready();
    await user.type(amount(), '250.000');
    await agreeAndSend(user, 'Tambah dana virtual');
    await waitFor(() => expect(posts).toHaveLength(1));
    await act(() => router.navigate(-1));
    await user.keyboard('{Escape}');
    expect(currentLocation()).toBe('/app/funding');
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /Mengirim/ })).toBeInTheDocument();
    const reload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(reload);
    expect(reload.defaultPrevented).toBe(true); // a reload would lose the key of this transfer
    answer();
    expect(await screen.findByText('Dana virtual Rp250.000,00 sudah ditambahkan')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(posts).toHaveLength(1);
    await act(() => router.navigate(-1));
    await waitFor(() => expect(currentLocation()).toBe('/app/portfolio'));
  });

  it('is in English when the language is English', async () => {
    usePreferencesStore.getState().setPreferences({ language: 'en' });
    renderApp('/app/funding', { user: CUSTOMER });
    expect(screen.getByRole('heading', { level: 1, name: 'Virtual funds' })).toBeInTheDocument();
    expect(await screen.findByText('Settled cash', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Funds history' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About virtual funds' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review top-up' })).toBeInTheDocument();
  });
});

it('hidden balances: no balance on the page, not in the sentences of the form either; the eye button shows them again', async () => {
  vi.stubEnv('VITE_ENABLE_TRANSFERS', 'true');
  usePreferencesStore.getState().setPreferences({ maskBalances: true });
  try {
    renderApp('/app/funding?direction=WITHDRAW', { user: CUSTOMER });
    const user = userEvent.setup();
    await screen.findByText('Bisa ditarik', {}, { timeout: 3000 });
    await waitFor(() => expect(amount()).toBeEnabled());
    await user.type(amount(), '1.000');
    expect(document.body).not.toHaveTextContent(/4\.99|3\.427/);
    await user.clear(amount());
    await user.type(amount(), '9.000.000');
    await user.tab();
    expect(screen.getByText('Dana yang bisa ditarik tidak cukup')).toBeInTheDocument();
    await user.click(balance().getByRole('button', { name: 'Tampilkan saldo' }));
    expect(balance().getByText('Rp4.992.500,00')).toBeInTheDocument();
    expect(screen.getByText(/Lebih besar dari yang bisa ditarik \(Rp3\.427/)).toBeInTheDocument();
  } finally {
    usePreferencesStore.getState().setPreferences({ maskBalances: false });
  }
});
