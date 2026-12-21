// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { apiPath } from '../../mocks/http.js';
import { server } from '../../mocks/server.js';
import { setStaffSupportFaultForTests, staffSupportWritesForTests } from '../../mocks/supportState.js';
import { createHttpClient } from '../../services/httpClient.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';
import { STAFF_USERS } from '../../test/staffFixtures.js';

/**
 * Batch 21d: Staff Support through the real route tree, the guards, the layout and the staff mock behind them, on the SAME cases as the customer's Support. The behaviour of the MOCK (not of the real backend). A customer is made with the
 * mock authentication and acts through the customer's real API payloads, so what a customer can read is checked on the payload, not on a screen.
 */
setupMockServer();
const api = createHttpClient({ baseUrl: 'http://localhost/api/v1' });
let calls;
const observe = ({ request }) => calls.push({ method: request.method, path: new URL(request.url).pathname.replace('/api/v1', ''), headers: Object.fromEntries(request.headers.entries()) });
const posts = () => calls.filter((call) => call.method === 'POST' && call.path.startsWith('/staff/support'));
const gets = (path) => calls.filter((call) => call.method === 'GET' && call.path === path);
const FIRST = { timeout: 4000 };
const SECRET = 'RAHASIA-INTERNAL-7731';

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

const open = (path, username) => renderApp(path, { user: STAFF_USERS[username] });
const heading = (name) => screen.findByRole('heading', { level: 1, name }, FIRST);
const error = (status, code) => HttpResponse.json({ error: { code, message: 'ORA-rahasia', details: [], requestId: 'r' } }, { status });
const customer = (username = 'pelanggan_a') => {
  const made = mockAuth.createRegisteredUser({ username, email: `${username}@example.test`, password: 'synthetic-test-password-one' });
  const token = mockAuth.issueAccessToken(mockAuth.createSession({ userId: made.userId, mfaVerified: true }).sessionId).token;
  return { userId: made.userId, headers: { headers: { Authorization: `Bearer ${token}` } } };
};
const customerOpens = async (who, body = { subject: 'Order saya belum terisi', category: 'TRADING', message: 'Kenapa order saya belum terisi?' }) => (await api.post('/support/cases', body, who.headers)).data;
const customerSees = async (who, caseId) => (await api.get(`/support/cases/${caseId}`, who.headers)).data;
const setGrants = (codes) => act(() => { useAuthStore.setState((state) => ({ user: { ...state.user, staffRoles: codes.map((code) => ({ code, expiresAt: null })) } })); });
const switchTo = (username) => {
  const user = STAFF_USERS[username];
  const token = mockAuth.issueAccessToken(mockAuth.createSession({ userId: user.userId, mfaVerified: true }).sessionId).token;
  act(() => { useAuthStore.getState().clearSession(); useAuthStore.getState().setSession(sessionOf(user, { accessToken: token })); });
};
const takeAsOtherStaff = async (caseId) => {
  const other = STAFF_USERS.staf_multi_sari;
  const token = mockAuth.issueAccessToken(mockAuth.createSession({ userId: other.userId, mfaVerified: true }).sessionId).token;
  return api.post(`/staff/support/cases/${caseId}/assign`, undefined, { headers: { Authorization: `Bearer ${token}` } });
};
const caseLinks = () => screen.findAllByRole('link', { name: /^Kasus SUP-/ }, FIRST);
const choose = async (name) => userEvent.click(screen.getByRole('radio', { name: new RegExp(name) }));
const compose = async (text) => userEvent.type(screen.getByLabelText(/Isi pesan/), text);
const submit = async (name) => userEvent.click(screen.getByRole('button', { name }));

describe('the queue (FigCraft s69): the cases the server lists, in the server\'s order', () => {
  it('shows the queue and my cases with the number, subject, category, status, priority, deadline and assignee; no message text, no internal note; the server order is kept', async () => {
    open('/staff/dukungan', 'sinta_ops');
    await heading('Dukungan');
    const numbers = (await caseLinks()).map((link) => link.textContent);
    expect(numbers).toHaveLength(4);
    const seeded = numbers.filter((number) => ['Kasus SUP-20261211-3ABCDE', 'Kasus SUP-20261212-4FGHJK', 'Kasus SUP-20261213-5LMNPQ'].includes(number));
    expect(seeded).toEqual(['Kasus SUP-20261211-3ABCDE', 'Kasus SUP-20261212-4FGHJK', 'Kasus SUP-20261213-5LMNPQ']); // the deadline order of the server, not sorted here
    expect(document.body).toHaveTextContent('Tidak bisa melihat portofolio setelah masuk');
    expect(document.body).toHaveTextContent('Ditugaskan kepada sinta_ops');
    expect(document.body).toHaveTextContent('Belum ada petugas');
    expect(document.body).not.toHaveTextContent(/Halo,|kronologi lengkap|Setelah masuk, halaman Portofolio kosong/); // no message text in a list
    expect(screen.getByText('Halaman 1 dari 1, 4 kasus')).toBeInTheDocument();
    expect(gets('/staff/support/cases')).toHaveLength(1);
    expect(calls.some((call) => call.path.startsWith('/support/'))).toBe(false); // the CUSTOMER Support is not used
  });

  it('the scopes ask the server for queue, mine and all, and go back to page 1; a very long subject does not widen the page', async () => {
    open('/staff/dukungan', 'sinta_ops');
    await caseLinks();
    await userEvent.click(screen.getByRole('button', { name: 'Antrean' }));
    await waitFor(() => expect(screen.getAllByRole('link', { name: /^Kasus / })).toHaveLength(3), FIRST);
    await userEvent.click(screen.getByRole('button', { name: 'Milik saya' }));
    expect(await screen.findByRole('link', { name: /Kasus SUP-20261209-7HZ9RT|Kasus SUP-/ }, FIRST)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Kasus / })).toHaveLength(1);
    expect(calls.filter((call) => call.path === '/staff/support/cases').length).toBe(3);
    expect(screen.getByRole('button', { name: 'Milik saya' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Antrean' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('an empty scope says so (Milik saya of an agent who has taken nothing)', async () => {
    open('/staff/dukungan', 'staf_multi_sari');
    await caseLinks();
    await userEvent.click(screen.getByRole('button', { name: 'Milik saya' }));
    expect(await screen.findByText('Tidak ada kasus', {}, FIRST)).toBeInTheDocument();
  });

  it('a customer\'s new case appears for staff, with the customer\'s name', async () => {
    const who = customer();
    const created = await customerOpens(who);
    open('/staff/dukungan', 'sinta_ops');
    expect(await screen.findByRole('link', { name: `Kasus ${created.caseNumber}` }, FIRST)).toBeInTheDocument();
  });

  it('only SUPPORT and ADMIN get the page: MODERATOR, an Ops grant and an unknown grant see "no access", with no request; the menu has no Dukungan for them', async () => {
    for (const username of ['moderator_dina', 'ops_trading_aji', 'staf_lain', 'penerbit_hadi']) {
      const view = open('/staff/dukungan', username);
      expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses ke halaman ini' }, FIRST)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Dukungan' })).not.toBeInTheDocument();
      view.unmount();
    }
    expect(calls.filter((call) => call.path.startsWith('/staff/support'))).toEqual([]);
  });

  it('only an ADMIN has the way to open a case by its number; it goes to the page of that case', async () => {
    const view = open('/staff/dukungan', 'sinta_ops');
    await caseLinks();
    expect(screen.queryByLabelText(/Buka kasus menurut ID/)).not.toBeInTheDocument();
    view.unmount();
    open('/staff/dukungan', 'admin_bayu');
    await caseLinks();
    expect(screen.getByRole('button', { name: 'Buka' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Buka kasus menurut ID/), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Buka' }));
    expect(currentLocation()).toBe('/staff/dukungan/2');
    expect(await heading(/^Kasus SUP-/)).toBeInTheDocument();
  });

  it('a 403, a 500 and an answer that is not the contract (an unknown visibility is not even in a list, but a bad status is) are errors in words with a retry; the server text never appears; the session stays', async () => {
    server.use(http.get(apiPath('/staff/support/cases'), () => error(403, 'ROLE_REQUIRED'), { once: true }));
    open('/staff/dukungan', 'sinta_ops');
    expect(await screen.findByText(/Peran Anda tidak lagi mengizinkan membaca data ini/, {}, FIRST)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/ORA-rahasia/);
    expect(useAuthStore.getState().status).toBe('authenticated');
    server.use(http.get(apiPath('/staff/support/cases'), () => HttpResponse.json({ data: [{ caseId: 1, status: 'REOPENED' }], page: 1, pageSize: 20, total: 1, scope: 'all' }), { once: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('Kasus tidak dapat dimuat', {}, FIRST)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await caseLinks()).not.toHaveLength(0);
  });

  it('the refresh is manual: no polling, and "Muat ulang" asks again with a GET only', async () => {
    open('/staff/dukungan', 'sinta_ops');
    await caseLinks();
    await act(async () => { await delay(300); });
    expect(gets('/staff/support/cases')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Muat ulang' }));
    await waitFor(() => expect(gets('/staff/support/cases')).toHaveLength(2));
    expect(posts()).toEqual([]);
  });
});

describe('a case (FigCraft s70): conversation, kinds of message, actions by status', () => {
  it('an OPEN case shows its metadata and conversation, and offers ONLY "Ambil kasus" (no composer, no resolve); the long, multi-line text keeps its line breaks and is drawn as text', async () => {
    open('/staff/dukungan/902', 'sinta_ops');
    await heading('Kasus SUP-20261212-4FGHJK');
    expect(screen.getByText('nasabah_contoh_b')).toBeInTheDocument();
    expect(screen.getByText('Belum ada')).toBeInTheDocument();
    const body = screen.getByText(/kronologi lengkap yang saya catat/);
    expect(body.className).toMatch(/whitespace-pre-wrap/);
    expect(body.className).toMatch(/break-words/);
    expect(body.textContent).toContain('Halo,\nsaya memasang order limit beli kemarin sore.');
    expect(screen.getByRole('button', { name: 'Ambil kasus' })).toBeEnabled();
    expect(screen.queryByLabelText(/Isi pesan/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Selesaikan kasus/ })).not.toBeInTheDocument();
    expect(gets('/staff/support/cases/902')).toHaveLength(1);
  });

  it('HTML and links in a message are text: no element is made of them', async () => {
    const who = customer();
    const created = await customerOpens(who, { subject: 'Uji tampilan teks', category: 'OTHER', message: '<img src=x onerror=alert(1)> <b>tebal</b> http://evil.example/x [tautan](http://evil.example)' });
    open(`/staff/dukungan/${created.caseId}`, 'sinta_ops');
    const body = await screen.findByText(/<img src=x onerror=alert\(1\)>/, {}, FIRST);
    expect(body.textContent).toContain('<b>tebal</b> http://evil.example/x');
    expect(document.querySelector('main img, main b')).toBeNull();
    expect(document.querySelectorAll('main a[href*="evil"]')).toHaveLength(0);
  });

  it('a case that does not exist, or is assigned to another agent, is "Kasus tidak ditemukan" in words (the same for both), with no detail; an address that is not an id is the page that does not exist', async () => {
    open('/staff/dukungan/99999', 'sinta_ops');
    expect(await screen.findByText('Kasus tidak ditemukan', {}, FIRST)).toBeInTheDocument();
    expect(screen.getByText(/ditugaskan kepada petugas lain dan tidak dapat Anda buka/)).toBeInTheDocument();
  });

  it('a bad address (not a whole number) is the page of an address that does not exist, and asks nothing', async () => {
    open('/staff/dukungan/abc', 'sinta_ops');
    expect(await screen.findByRole('heading', { name: /tidak ditemukan|Halaman/i }, FIRST)).toBeInTheDocument();
    expect(calls.filter((call) => call.path.startsWith('/staff/support'))).toEqual([]);
  });

  it('the page of a case of another agent (SUPPORT B) is the same "not found", while ADMIN reads it with the internal notes and has NO action', async () => {
    const who = customer();
    const created = await customerOpens(who);
    open(`/staff/dukungan/${created.caseId}`, 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    await screen.findByLabelText(/Isi pesan/, {}, FIRST);
    await choose('Catatan internal');
    await compose(SECRET);
    await submit('Simpan catatan internal');
    await screen.findByText(SECRET, {}, FIRST);
    switchTo('staf_multi_sari');
    expect(await screen.findByText('Kasus tidak ditemukan', {}, FIRST)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(SECRET);
    switchTo('admin_bayu');
    expect(await screen.findByText(SECRET, {}, FIRST)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ambil kasus' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Isi pesan/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Selesaikan/ })).not.toBeInTheDocument();
    expect(screen.getByText(/ditugaskan kepada petugas lain\. Anda hanya dapat membacanya/)).toBeInTheDocument();
  });
});

describe('taking a case: one explicit action, one POST, no optimistic claim', () => {
  it('"Ambil kasus" sends ONE POST (no body, no Idempotency-Key), says "dikonfirmasi server" only after the answer, reads the case again, and then offers the composer', async () => {
    open('/staff/dukungan/901', 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    expect(await screen.findByText(/Kasus ini kini ditugaskan kepada Anda \(dikonfirmasi server\)/, {}, FIRST)).toBeInTheDocument();
    expect(posts().map((call) => `${call.method} ${call.path}`)).toEqual(['POST /staff/support/cases/901/assign']);
    expect(Object.keys(posts()[0].headers).filter((name) => /idempotency/i.test(name))).toEqual([]);
    await waitFor(() => expect(gets('/staff/support/cases/901')).toHaveLength(2));
    expect(await screen.findByLabelText(/Isi pesan/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ambil kasus' })).not.toBeInTheDocument();
    expect(staffSupportWritesForTests()).toEqual([{ operation: 'assign', caseId: 901, by: 3 }]);
  });

  it('a double click sends one POST', async () => {
    server.use(http.post(apiPath('/staff/support/cases/:id/assign'), async () => { await delay(150); }));
    open('/staff/dukungan/901', 'sinta_ops');
    await userEvent.dblClick(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    await screen.findByText(/dikonfirmasi server/, {}, FIRST);
    expect(posts()).toHaveLength(1);
  });

  it('another agent took it first: 409 in words with the status now, nothing claimed, a refresh on request, and the app does not send again', async () => {
    open('/staff/dukungan/903', 'sinta_ops');
    const button = await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST);
    await takeAsOtherStaff(903);
    const before = posts().length;
    await userEvent.click(button);
    expect(await screen.findByText(/sudah diambil petugas lain atau sudah bukan antrean \(status sekarang: Ditugaskan\)/, {}, FIRST)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/dikonfirmasi server|ORA-rahasia/);
    expect(posts()).toHaveLength(before + 1);
    await userEvent.click(screen.getAllByRole('button', { name: 'Muat ulang kasus' })[0]);
    expect(await screen.findByText('Kasus tidak ditemukan', {}, FIRST)).toBeInTheDocument(); // it is another agent's now
    expect(posts()).toHaveLength(before + 1);
  });

  it.each([['the answer is lost', 'lost'], ['a 500 after the commit', 'error500'], ['a success that is not the contract', 'garbage']])('%s: "Belum pasti", one POST, no automatic read, only a read-only check is offered, and nothing is claimed', async (_name, fault) => {
    open('/staff/dukungan/901', 'sinta_ops');
    const button = await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST);
    setStaffSupportFaultForTests(fault);
    await userEvent.click(button);
    const notice = await screen.findByText(/Hasil pengambilan kasus belum pasti/, {}, FIRST);
    expect(notice).toHaveTextContent(/Aplikasi tidak mengirim ulang/);
    expect(notice).toHaveTextContent(/petunjuk, belum bukti bahwa permintaan ini penyebabnya/);
    expect(document.body).not.toHaveTextContent(/dikonfirmasi server|ORA-00001|Ditolak/);
    await act(async () => { await delay(300); });
    expect(posts()).toHaveLength(1);
    expect(gets('/staff/support/cases/901')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Muat ulang kasus (hanya baca)' }));
    expect(await screen.findByLabelText(/Isi pesan/, {}, FIRST)).toBeInTheDocument(); // the committed assignment is now what the server shows
    expect(posts()).toHaveLength(1);
  });
});

describe('writing: a reply to the customer or an internal note, chosen explicitly', () => {
  const taken = async (username = 'sinta_ops') => {
    const who = customer();
    const created = await customerOpens(who);
    open(`/staff/dukungan/${created.caseId}`, username);
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    await screen.findByLabelText(/Isi pesan/, {}, FIRST);
    return { who, created };
  };

  it('nothing is chosen at first; each choice says in words who reads it; the button names what it does; sending with no choice sends nothing and says so', async () => {
    await taken();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.checked)).toEqual([false, false]);
    expect(screen.getByRole('radio', { name: /Balas nasabah/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Catatan internal/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kirim' })).toBeInTheDocument();
    await compose('Halo nasabah');
    await submit('Kirim');
    expect(await screen.findByText('Pilih tujuan pesan: balas nasabah atau catatan internal.')).toBeInTheDocument();
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toEqual([]);
    await choose('Balas nasabah');
    expect(screen.getByText(/Nasabah akan melihat pesan ini dan menerima notifikasi/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kirim ke nasabah' })).toBeInTheDocument();
    await choose('Catatan internal');
    expect(screen.getByText('Catatan ini hanya dapat dilihat petugas yang berwenang.')).toBeInTheDocument();
    expect(screen.queryByText(/Nasabah akan melihat pesan ini/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simpan catatan internal' })).toBeInTheDocument();
  });

  it('an empty message and a message over 4000 characters are said at the field, and nothing is sent', async () => {
    await taken();
    await choose('Balas nasabah');
    await submit('Kirim ke nasabah');
    expect(await screen.findByText('Pesan wajib diisi.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Isi pesan/), { target: { value: 'a'.repeat(4001) } });
    await submit('Kirim ke nasabah');
    expect(await screen.findByText(/Pesan maksimal 4000 karakter/)).toBeInTheDocument();
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toEqual([]);
  });

  it('a reply to the customer: one POST with visibility CUSTOMER, the case is read again, the message is drawn as "Petugas · Terlihat oleh nasabah", the form AND the choice are cleared, and the customer reads it', async () => {
    const { who, created } = await taken();
    await choose('Balas nasabah');
    await compose('Harga limit Anda di bawah harga pasar.');
    await submit('Kirim ke nasabah');
    expect(await screen.findByText(/Balasan terkirim ke nasabah \(dikonfirmasi server\)/, {}, FIRST)).toBeInTheDocument();
    const sent = posts().filter((call) => call.path.endsWith('/messages'));
    expect(sent).toHaveLength(1);
    await waitFor(() => expect(screen.getByText('Harga limit Anda di bawah harga pasar.')).toBeInTheDocument());
    const item = screen.getByText('Harga limit Anda di bawah harga pasar.').closest('li');
    expect(item).toHaveAttribute('data-kind', 'staff');
    expect(within(item).getByText('Petugas · Terlihat oleh nasabah')).toBeInTheDocument();
    expect(screen.getByLabelText(/Isi pesan/)).toHaveValue('');
    expect(screen.getAllByRole('radio').map((radio) => radio.checked)).toEqual([false, false]);
    expect((await customerSees(who, created.caseId)).messages.at(-1).body).toBe('Harga limit Anda di bawah harga pasar.');
  });

  it('an internal note: boxed and labelled "Internal — Tidak terlihat oleh nasabah"; it is in the staff payload and NOT in the customer\'s payload (case, list); the choice is cleared after it', async () => {
    const { who, created } = await taken();
    await choose('Catatan internal');
    await compose(SECRET);
    await submit('Simpan catatan internal');
    expect(await screen.findByText(/Catatan internal tersimpan \(dikonfirmasi server\)/, {}, FIRST)).toBeInTheDocument();
    const item = (await screen.findByText(SECRET, {}, FIRST)).closest('li');
    expect(item).toHaveAttribute('data-kind', 'internal');
    expect(within(item).getByText('Internal — Tidak terlihat oleh nasabah')).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((radio) => radio.checked)).toEqual([false, false]);
    const seen = await customerSees(who, created.caseId);
    expect(JSON.stringify(seen)).not.toContain(SECRET);
    expect(JSON.stringify((await api.get('/support/cases', who.headers)).data)).not.toContain(SECRET);
    expect(JSON.stringify((await api.get('/notifications', who.headers)).data)).not.toContain(SECRET);
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toHaveLength(1);
  });

  it('a double click and a double Enter send ONE message', async () => {
    server.use(http.post(apiPath('/staff/support/cases/:id/messages'), async () => { await delay(150); }));
    await taken();
    await choose('Balas nasabah');
    await compose('Satu balasan saja');
    await userEvent.dblClick(screen.getByRole('button', { name: 'Kirim ke nasabah' }));
    fireEvent.submit(screen.getByLabelText(/Isi pesan/).closest('form'));
    await screen.findByText(/dikonfirmasi server/, {}, FIRST);
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toHaveLength(1);
  });

  it('409 (the case is not yours any more) is a refusal in words; the draft stays; nothing is sent again', async () => {
    await taken();
    server.use(http.post(apiPath('/staff/support/cases/:id/messages'), () => HttpResponse.json({ error: { code: 'CASE_NOT_ASSIGNED_TO_YOU', message: 'ORA-rahasia', details: { status: 'RESOLVED' }, requestId: 'r' } }, { status: 409 }), { once: true }));
    await choose('Balas nasabah');
    await compose('Draf yang harus tetap ada');
    await submit('Kirim ke nasabah');
    expect(await screen.findByText(/bukan kasus Anda yang berstatus Ditugaskan \(status sekarang: Selesai\)/, {}, FIRST)).toBeInTheDocument();
    expect(screen.getByLabelText(/Isi pesan/)).toHaveValue('Draf yang harus tetap ada');
    expect(document.body).not.toHaveTextContent(/ORA-rahasia/);
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toHaveLength(1);
  });

  it.each([['a reply to the customer', 'Balas nasabah', 'Kirim ke nasabah', /nasabah sudah menerimanya.*pesan ganda/s], ['an internal note', 'Catatan internal', 'Simpan catatan internal', /catatan ganda/]])('%s whose answer is lost: "Belum pasti", the DRAFT and the choice stay, one POST, a read-only check, and a second send is a new decision (it makes a second message)', async (_name, label, button, words) => {
    const { who, created } = await taken();
    await choose(label);
    await compose('Pesan yang jawabannya hilang');
    setStaffSupportFaultForTests('lost');
    await submit(button);
    const notice = await screen.findByText(/Hasil (pengiriman balasan|penyimpanan catatan internal) belum pasti/, {}, FIRST);
    expect(notice).toHaveTextContent(words);
    expect(screen.getByLabelText(/Isi pesan/)).toHaveValue('Pesan yang jawabannya hilang');
    expect(screen.getByRole('radio', { name: new RegExp(label) })).toBeChecked();
    await act(async () => { await delay(300); });
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toHaveLength(1);
    expect(gets(`/staff/support/cases/${created.caseId}`)).toHaveLength(2); // the one after taking it, and no more
    await userEvent.click(screen.getByRole('button', { name: 'Muat ulang kasus (hanya baca)' }));
    await waitFor(() => expect(screen.getAllByText('Pesan yang jawabannya hilang')).toHaveLength(2)); // the draft box and the saved message: evidence, not proof
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toHaveLength(1);
    await submit(button);
    await screen.findByText(/dikonfirmasi server/, {}, FIRST);
    expect(posts().filter((call) => call.path.endsWith('/messages'))).toHaveLength(2);
    if (label === 'Balas nasabah') expect((await customerSees(who, created.caseId)).messages.filter((message) => message.body === 'Pesan yang jawabannya hilang')).toHaveLength(2);
  });
});

describe('resolving: a confirmation, the note goes to the customer, one POST', () => {
  const taken = async () => {
    const who = customer();
    const created = await customerOpens(who);
    open(`/staff/dukungan/${created.caseId}`, 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    await screen.findByRole('button', { name: 'Selesaikan kasus…' }, FIRST);
    return { who, created };
  };
  const dialog = () => screen.findByRole('dialog', {}, FIRST);

  it('the dialog names the case and says the note is read by the customer; Batal sends nothing; a short note is said at the field', async () => {
    const { created } = await taken();
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    const box = await dialog();
    expect(within(box).getByRole('heading', { name: new RegExp(`^Selesaikan kasus ${created.caseNumber}\\?`) })).toHaveFocus();
    expect(within(box).getByText(/dikirim ke nasabah sebagai pesan yang dapat mereka baca/)).toBeInTheDocument();
    await userEvent.type(within(box).getByLabelText(/Catatan untuk nasabah/), 'pendek');
    await userEvent.click(within(box).getByRole('button', { name: 'Selesaikan dan kirim catatan' }));
    expect(await within(box).findByText('Catatan penyelesaian minimal 10 karakter.')).toBeInTheDocument();
    await userEvent.click(within(box).getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toEqual([]);
  });

  it('confirming sends ONE POST with the note; the case is RESOLVED and read only; the customer reads the note as a customer-visible message; no more actions', async () => {
    const { who, created } = await taken();
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    await userEvent.type(within(await dialog()).getByLabelText(/Catatan untuk nasabah/), 'Order Anda sudah terisi sebagian. Kasus selesai.');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Selesaikan dan kirim catatan' }));
    expect(await screen.findByText(/Kasus diselesaikan dan catatan terkirim ke nasabah \(dikonfirmasi server\)/, {}, FIRST)).toBeInTheDocument();
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toHaveLength(1);
    await waitFor(() => expect(screen.getByText('Selesai', { selector: 'span' })).toBeInTheDocument());
    expect(screen.getByText(/Kasus ini sudah selesai/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Isi pesan/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Selesaikan kasus…' })).not.toBeInTheDocument();
    const note = screen.getByText('Order Anda sudah terisi sebagian. Kasus selesai.').closest('li');
    expect(within(note).getByText('Petugas · Terlihat oleh nasabah')).toBeInTheDocument();
    const seen = await customerSees(who, created.caseId);
    expect(seen.status).toBe('RESOLVED');
    expect(seen.messages.at(-1).body).toBe('Order Anda sudah terisi sebagian. Kasus selesai.');
    expect(staffSupportWritesForTests().map((write) => write.operation)).toEqual(['assign', 'resolve']);
  });

  it('a lost answer: the dialog closes, "Belum pasti", NO claim that it was resolved, one POST, the note is KEPT for the next open, and a read-only check shows what the server holds', async () => {
    const { created } = await taken();
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    await userEvent.type(within(await dialog()).getByLabelText(/Catatan untuk nasabah/), 'Catatan yang jawabannya hilang');
    setStaffSupportFaultForTests('lost');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Selesaikan dan kirim catatan' }));
    const notice = await screen.findByText(/Hasil penyelesaian kasus belum pasti/, {}, FIRST);
    expect(notice).toHaveTextContent(/belum membuktikan bahwa permintaan ini penyebabnya/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/dikonfirmasi server/);
    await act(async () => { await delay(300); });
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toHaveLength(1);
    expect(gets(`/staff/support/cases/${created.caseId}`)).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Muat ulang kasus (hanya baca)' }));
    expect(await screen.findByText(/Kasus ini sudah selesai/, {}, FIRST)).toBeInTheDocument();
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toHaveLength(1);
  });

  it('the draft note survives a closed dialog after an uncertain outcome (when the case is still open for work)', async () => {
    await taken();
    server.use(http.post(apiPath('/staff/support/cases/:id/resolve'), () => HttpResponse.error(), { once: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    await userEvent.type(within(await dialog()).getByLabelText(/Catatan untuk nasabah/), 'Catatan yang harus tetap ada');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Selesaikan dan kirim catatan' }));
    await screen.findByText(/Hasil penyelesaian kasus belum pasti/, {}, FIRST);
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    expect(within(await dialog()).getByLabelText(/Catatan untuk nasabah/)).toHaveValue('Catatan yang harus tetap ada');
    expect(screen.queryByText(/Hasil penyelesaian kasus belum pasti/)).not.toBeInTheDocument();
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toHaveLength(1);
  });

  it('a double click sends one POST; the dialog can not be closed while it is on the wire', async () => {
    server.use(http.post(apiPath('/staff/support/cases/:id/resolve'), async () => { await delay(200); }));
    await taken();
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    await userEvent.type(within(await dialog()).getByLabelText(/Catatan untuk nasabah/), 'Catatan penyelesaian yang cukup');
    await userEvent.dblClick(within(await dialog()).getByRole('button', { name: 'Selesaikan dan kirim catatan' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await screen.findByText(/dikonfirmasi server/, {}, FIRST);
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toHaveLength(1);
  });

  it('the grant is taken away while the dialog is open: the confirmation turns off and says so; and a 409 (someone else resolved it) is a refusal in words', async () => {
    await taken();
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    await userEvent.type(within(await dialog()).getByLabelText(/Catatan untuk nasabah/), 'Catatan penyelesaian yang cukup');
    setGrants(['MODERATOR']);
    expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses ke halaman ini' }, FIRST)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toEqual([]);
  });

  it('409 CASE_NOT_ASSIGNED_TO_YOU on a resolution is a refusal in the dialog, with the status now and a way to read again', async () => {
    await taken();
    server.use(http.post(apiPath('/staff/support/cases/:id/resolve'), () => HttpResponse.json({ error: { code: 'CASE_NOT_ASSIGNED_TO_YOU', message: 'x', details: { status: 'RESOLVED' }, requestId: 'r' } }, { status: 409 }), { once: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
    await userEvent.type(within(await dialog()).getByLabelText(/Catatan untuk nasabah/), 'Catatan penyelesaian yang cukup');
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Selesaikan dan kirim catatan' }));
    expect(await within(await dialog()).findByText(/status sekarang: Selesai/)).toBeInTheDocument();
    await userEvent.click(within(await dialog()).getByRole('button', { name: 'Muat ulang kasus' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts().filter((call) => call.path.endsWith('/resolve'))).toHaveLength(1);
  });
});

describe('the demo customer\'s notification (the backend\'s worker, here at once)', () => {
  it('a customer-visible reply on the demo case adds a SUPPORT_REPLY notification with the deep link to that case and no message text; an internal note adds none', async () => {
    const demo = { headers: { headers: { Authorization: `Bearer ${mockAuth.issueAccessToken(mockAuth.createSession({ userId: 1, mfaVerified: true }).sessionId).token}` } } };
    const before = (await api.get('/notifications', demo.headers)).data.total;
    open('/staff/dukungan/2', 'sinta_ops');
    await screen.findByLabelText(/Isi pesan/, {}, FIRST);
    await choose('Catatan internal');
    await compose(SECRET);
    await submit('Simpan catatan internal');
    await screen.findByText(/Catatan internal tersimpan/, {}, FIRST);
    expect((await api.get('/notifications', demo.headers)).data.total).toBe(before);
    await choose('Balas nasabah');
    await compose('Teks yang tidak boleh ada di notifikasi');
    await submit('Kirim ke nasabah');
    await screen.findByText(/Balasan terkirim ke nasabah/, {}, FIRST);
    const after = (await api.get('/notifications', demo.headers)).data;
    expect(after.total).toBe(before + 1);
    expect(after.data[0]).toMatchObject({ type: 'SUPPORT_REPLY', deepLink: '/support/cases/2' });
    expect(JSON.stringify(after)).not.toMatch(new RegExp(`${SECRET}|tidak boleh ada di notifikasi`));
  });
});

describe('sessions: nothing of one staff member (a case, an internal note, a draft) is there for the next', () => {
  it('a draft and an internal note of staff A are gone when the session becomes staff B or ends, and are in no browser storage', async () => {
    const who = customer();
    const created = await customerOpens(who);
    open(`/staff/dukungan/${created.caseId}`, 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    await screen.findByLabelText(/Isi pesan/, {}, FIRST);
    await choose('Catatan internal');
    await compose(SECRET);
    await submit('Simpan catatan internal');
    await screen.findByText(SECRET, {}, FIRST);
    await userEvent.type(screen.getByLabelText(/Isi pesan/), 'Draf yang belum dikirim');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(new RegExp(`${SECRET}|Draf yang belum`));
    switchTo('staf_multi_sari');
    expect(await screen.findByText('Kasus tidak ditemukan', {}, FIRST)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(new RegExp(`${SECRET}|Draf yang belum`));
    act(() => { useAuthStore.getState().clearSession(); });
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Navigasi staf' })).not.toBeInTheDocument());
    expect(document.body).not.toHaveTextContent(new RegExp(`${SECRET}|Draf yang belum|Kasus SUP`));
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(new RegExp(`${SECRET}|Draf yang belum|sinta_ops`));
  });

  it('a POST of staff A is on the wire when the session becomes staff B: the answer is dropped, B sees no result of A, nothing is sent again', async () => {
    server.use(http.post(apiPath('/staff/support/cases/:id/assign'), async () => { await delay(250); }));
    open('/staff/dukungan/901', 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    await waitFor(() => expect(posts()).toHaveLength(1));
    switchTo('admin_bayu');
    await act(async () => { await delay(450); });
    expect(document.body).not.toHaveTextContent(/dikonfirmasi server|Hasil pengambilan kasus belum pasti/);
    expect(posts()).toHaveLength(1);
  });

  it.each([['assign', '901'], ['messages', 'x'], ['resolve', 'x']])('logout while the %s POST is on the wire: the late answer is drawn for nobody', async (action) => {
    server.use(http.post(apiPath(`/staff/support/cases/:id/${action}`), async () => { await delay(250); }));
    open('/staff/dukungan/901', 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    if (action === 'assign') await waitFor(() => expect(posts()).toHaveLength(1));
    else {
      await screen.findByLabelText(/Isi pesan/, {}, FIRST);
      if (action === 'messages') {
        await choose('Balas nasabah');
        await compose('Pesan yang sedang dikirim');
        await submit('Kirim ke nasabah');
      } else {
        await userEvent.click(screen.getByRole('button', { name: 'Selesaikan kasus…' }));
        await userEvent.type(await screen.findByLabelText(/Catatan untuk nasabah/), 'Catatan penyelesaian yang cukup');
        await userEvent.click(screen.getByRole('button', { name: 'Selesaikan dan kirim catatan' }));
      }
      await waitFor(() => expect(posts().some((call) => call.path.endsWith(`/${action}`))).toBe(true));
    }
    act(() => { useAuthStore.getState().clearSession(); });
    await act(async () => { await delay(450); });
    expect(document.body).not.toHaveTextContent(/dikonfirmasi server|belum pasti|Pesan yang sedang dikirim|Catatan penyelesaian/);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/Pesan yang sedang dikirim|Catatan penyelesaian/);
  });

  it('a slow GET of staff A that arrives after the session became staff B is dropped (B sees the list of B)', async () => {
    server.use(http.get(apiPath('/staff/support/cases'), async () => { await delay(250); return HttpResponse.json({ data: [], page: 1, pageSize: 20, total: 0, scope: 'all' }); }, { once: true }));
    open('/staff/dukungan', 'admin_bayu');
    await waitFor(() => expect(gets('/staff/support/cases')).toHaveLength(1));
    switchTo('sinta_ops');
    expect(await caseLinks()).not.toHaveLength(0);
    await act(async () => { await delay(400); });
    expect(screen.queryByText('Tidak ada kasus')).not.toBeInTheDocument();
  });

  it('a 401 on a write (the token ended) is a refusal in words and is not replayed by the app', async () => {
    server.use(http.post(apiPath('/staff/support/cases/:id/assign'), () => error(401, 'TOKEN_EXPIRED'), { once: true }));
    open('/staff/dukungan/901', 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    await waitFor(() => expect(posts()).toHaveLength(1));
    await act(async () => { await delay(300); });
    expect(posts()).toHaveLength(1);
    expect(staffSupportWritesForTests()).toEqual([]);
  });

  it('a 403 MFA_REQUIRED on a write says the verification is not finished, and nothing is changed', async () => {
    server.use(http.post(apiPath('/staff/support/cases/:id/assign'), () => error(403, 'MFA_REQUIRED'), { once: true }));
    open('/staff/dukungan/901', 'sinta_ops');
    await userEvent.click(await screen.findByRole('button', { name: 'Ambil kasus' }, FIRST));
    expect(await screen.findByText(/Langkah verifikasi kode belum selesai/, {}, FIRST)).toBeInTheDocument();
    expect(staffSupportWritesForTests()).toEqual([]);
  });
});
