// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { apiPath, errorResponse } from '../../mocks/http.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { setupMockServer } from '../../test/mockServer.js';
import { renderApp } from '../../test/routerHelpers.jsx';
import { STAFF_USERS } from '../../test/staffFixtures.js';

/** The audit log, the role holders, the incidents and the learning assistant through the real routes, guards and the staff mock: what each role sees, and one write of each kind. */
setupMockServer();
let calls;
const observe = ({ request }) => calls.push({ method: request.method, url: new URL(request.url) });
const sent = (method) => calls.filter((call) => call.method === method && call.url.pathname.startsWith('/api/v1/staff')).map((call) => call.url.pathname.replace('/api/v1', ''));
const FIRST = { timeout: 4000 };
const REASON = 'Peran ini tidak lagi diperlukan';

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
const list = (name) => screen.findByRole('list', { name }, FIRST);
const titles = (records) => [...records.children].map((item) => item.querySelector('.font-bold').textContent);
const dialog = async () => within(await screen.findByRole('dialog', {}, FIRST));

describe('Log Audit', () => {
  it('COMPLIANCE reads who did what, and narrows it by action and by day', async () => {
    open('/staff/log-audit', 'kepatuhan_wira');
    expect(titles(await list('Catatan audit'))).toHaveLength(6);
    expect(screen.getByText('Halaman 1 dari 2, 12 catatan')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Tindakan'), 'Mengubah saklar layanan');
    await waitFor(() => expect(titles(screen.getByRole('list', { name: 'Catatan audit' }))).toEqual(['Mengubah saklar layanan', 'Mengubah saklar layanan']));
    fireEvent.change(screen.getByLabelText('Sampai'), { target: { value: '2020-01-01' } });
    expect(await screen.findByText('Tidak ada catatan', {}, FIRST)).toBeInTheDocument();
    expect(calls.at(-1).url.searchParams.get('to')).toBe('2020-01-01T16:59:59.999Z');
    expect(sent('POST')).toEqual([]);
  });

  it('keeps the range in order: a start after the end moves the end', async () => {
    open('/staff/log-audit', 'kepatuhan_wira');
    await list('Catatan audit');
    fireEvent.change(screen.getByLabelText('Sampai'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Sejak'), { target: { value: '2026-12-05' } });
    expect(screen.getByLabelText('Sampai')).toHaveValue('2026-12-05');
  });
});

describe('Pemegang peran', () => {
  it('ADMIN revokes the role of somebody else: the role is gone from the list and the audit log says it', async () => {
    const view = open('/staff/peran-akses', 'admin_bayu');
    await list('Daftar pemegang peran');
    expect(screen.queryByRole('button', { name: 'Cabut Admin dari admin_bayu' })).toBeNull(); // never the own role
    await userEvent.click(screen.getByRole('button', { name: 'Cabut Operasi AI dari ops_ai_maya' }));
    const form = await dialog();
    await userEvent.click(form.getByRole('button', { name: 'Cabut peran' }));
    expect(sent('POST')).toEqual([]); // a reason is needed first
    await userEvent.type(form.getByLabelText(/Alasan/), REASON);
    await userEvent.click(form.getByRole('button', { name: 'Cabut peran' }));
    expect(await screen.findByText('Peran dicabut', {}, FIRST)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cabut Operasi AI dari ops_ai_maya' })).toBeNull());
    expect(sent('POST')).toHaveLength(1);
    view.unmount();
    open('/staff/log-audit', 'admin_bayu');
    expect(titles(await list('Catatan audit'))[0]).toBe('Mencabut peran staf');
  });

  it('SECURITY_OPS sees the holders without a revoke button, and SUPPORT sees and asks nothing', async () => {
    const view = open('/staff/peran-akses', 'ops_keamanan_tio');
    await list('Daftar pemegang peran');
    expect(screen.queryByRole('button', { name: /^Cabut/ })).toBeNull();
    view.unmount();
    calls = [];
    open('/staff/peran-akses', 'sinta_ops');
    await screen.findByRole('heading', { level: 1, name: 'Peran dan Akses' }, FIRST);
    expect(screen.queryByRole('heading', { name: 'Pemegang peran' })).toBeNull();
    expect(sent('GET')).toEqual([]);
  });
});

describe('Akun pengguna', () => {
  const openAccount = async (name) => {
    const field = await screen.findByRole('textbox', { name: 'Nama pengguna' }, FIRST);
    await userEvent.clear(field);
    await userEvent.type(field, `${name}{Enter}`);
  };

  it('SECURITY_OPS suspends a customer: the sessions end, the account cannot be used, and it can be reinstated', async () => {
    const session = mockAuth.createSession({ userId: 2 });
    open('/staff/peran-akses', 'ops_keamanan_tio');
    await openAccount('pengguna_baru');
    expect(await screen.findByText('pe***u', {}, FIRST)).toBeInTheDocument(); // a customer's name comes back masked
    expect(screen.getByRole('button', { name: 'Keluarkan dari semua perangkat' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tangguhkan akun' }));
    const form = await dialog();
    await userEvent.type(form.getByLabelText(/Alasan/), 'Laporan pengambilalihan akun');
    await userEvent.click(form.getByRole('button', { name: 'Tangguhkan akun' }));
    expect(await screen.findByText('Akun ditangguhkan', {}, FIRST)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Pulihkan akun' }, FIRST)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Keluarkan dari semua perangkat' })).toBeNull(); // no session is left
    expect(mockAuth.isSessionUsable(session.sessionId)).toBe(false);
    expect(sent('PUT')).toEqual(['/staff/users/2/status']);
  });

  it('signs a user out everywhere without suspending the account', async () => {
    const session = mockAuth.createSession({ userId: 2 });
    open('/staff/peran-akses', 'admin_bayu');
    await openAccount('pengguna_baru');
    await userEvent.click(await screen.findByRole('button', { name: 'Keluarkan dari semua perangkat' }, FIRST));
    const form = await dialog();
    await userEvent.type(form.getByLabelText(/Alasan/), 'Ponsel pengguna hilang');
    await userEvent.click(form.getByRole('button', { name: 'Keluarkan dari semua perangkat' }));
    expect(await screen.findByText('Semua sesi diakhiri', {}, FIRST)).toBeInTheDocument();
    expect(mockAuth.isSessionUsable(session.sessionId)).toBe(false);
    expect(mockAuth.findMockUserById(2).status).toBe('ACTIVE');
  });

  it('offers no change for a staff account to SECURITY_OPS, nor for the own account, and says when a name is unknown', async () => {
    const view = open('/staff/peran-akses', 'ops_keamanan_tio');
    await openAccount('moderator_dina');
    expect(await screen.findByText('Peran Anda tidak dapat mengubah akun ini', {}, FIRST)).toBeInTheDocument();
    await openAccount('tidak_ada');
    expect(await screen.findByText('Akun tidak ditemukan', {}, FIRST)).toBeInTheDocument();
    view.unmount();
    open('/staff/peran-akses', 'admin_bayu');
    await openAccount('admin_bayu');
    expect(await screen.findByText('Peran Anda tidak dapat mengubah akun ini', {}, FIRST)).toBeInTheDocument();
    expect([...sent('PUT'), ...sent('POST')]).toEqual([]);
  });
});

describe('Insiden', () => {
  it('records an incident, adds the step that closes it, and then offers no more steps', async () => {
    open('/staff/insiden', 'ops_trading_aji');
    expect(titles(await list('Daftar insiden'))).toEqual(['INC-DEMO-0041']);
    await userEvent.click(screen.getByRole('button', { name: 'Catat insiden' }));
    let form = await dialog();
    await userEvent.selectOptions(form.getByLabelText(/Layanan/), 'Data pasar');
    await userEvent.type(form.getByLabelText(/Ringkasan/), 'Harga berhenti diperbarui sejak pagi');
    await userEvent.click(form.getByRole('button', { name: 'Catat insiden' }));
    expect(await screen.findByText('Insiden dicatat', {}, FIRST)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Lihat langkah INC-DEMO-0042' }, FIRST));
    await userEvent.click(await screen.findByRole('button', { name: 'Tambah langkah' }, FIRST));
    form = await dialog();
    await userEvent.selectOptions(form.getByLabelText(/Langkah/), 'Ditutup');
    await userEvent.type(form.getByLabelText(/Keterangan/), 'Harga kembali normal');
    await userEvent.click(form.getByRole('button', { name: 'Tambah langkah' }));
    expect(await screen.findByText('Langkah dicatat', {}, FIRST)).toBeInTheDocument();
    await waitFor(() => expect(titles(screen.getByRole('list', { name: 'Daftar insiden' }))).toEqual(['INC-DEMO-0041'])); // closed: no longer under "Berjalan"
    await userEvent.click(screen.getByRole('tab', { name: 'Semua' }));
    expect(await screen.findByText('Harga kembali normal', {}, FIRST)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tambah langkah' })).toBeNull();
    expect(sent('POST')).toEqual(['/staff/ops/incidents', '/staff/ops/incidents/42/events']);
  });

  it('a switch can name an open incident of the same service, and the incident then lists the switch', async () => {
    const view = open('/staff/kontrol-simulasi', 'admin_bayu');
    const card = (await screen.findByRole('heading', { level: 3, name: 'Posting komunitas' }, FIRST)).closest('li');
    await userEvent.click(within(card).getByRole('button', { name: /Nyalakan/ }));
    const form = await dialog();
    await userEvent.selectOptions(await form.findByLabelText('Terkait insiden (opsional)', {}, FIRST), 'INC-DEMO-0041');
    await userEvent.type(form.getByLabelText(/Alasan/), 'Spam sudah dibersihkan');
    await userEvent.click(form.getByRole('button', { name: /^Nyalakan/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), FIRST);
    view.unmount();
    open('/staff/insiden', 'admin_bayu');
    await userEvent.click(await screen.findByRole('button', { name: 'Lihat langkah INC-DEMO-0041' }, FIRST));
    const steps = await list('Langkah INC-DEMO-0041');
    expect(steps.children).toHaveLength(4); // two steps and one switch, then the new switch: the server's note about it says the same
    expect(steps).not.toHaveTextContent(/opened for|Service switch/);
  });
});

describe('Ketentuan dan privasi', () => {
  it('an admin reads the waiting text, approves it with a reason, and customers then get the new version', async () => {
    const versionNow = async () => (await (await fetch(`${window.location.origin}/api/v1/legal`)).json()).version;
    const before = await versionNow();
    open('/staff/kontrol-simulasi', 'admin_bayu');
    const approve = await screen.findByRole('button', { name: 'Setujui teks ini' }, FIRST);
    for (const title of ['Ketentuan Layanan (draf)', 'Kebijakan Privasi (draf)', 'Terms of Service (draft)', 'Privacy Policy (draft)']) expect(screen.getByText(title)).toBeInTheDocument();
    await userEvent.click(approve);
    const form = await dialog();
    await userEvent.type(form.getByLabelText(/Alasan/), 'Teks sudah dibaca lengkap');
    await userEvent.click(form.getByRole('button', { name: 'Setujui teks ini' }));
    expect(await screen.findByText('Teks disetujui dan sudah berlaku', {}, FIRST)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Setujui teks ini' })).toBeNull());
    expect(sent('POST')).toEqual(['/staff/legal/approval']);
    expect(await versionNow()).toBe(before + 1);
  });

  it('a text that was replaced meanwhile is not approved, and the reason is said in words', async () => {
    server.use(http.post(apiPath('/staff/legal/approval'), () => errorResponse({ status: 409, code: 'LEGAL_TEXT_NOT_WAITING', message: 'x' })));
    open('/staff/kontrol-simulasi', 'admin_bayu');
    await userEvent.click(await screen.findByRole('button', { name: 'Setujui teks ini' }, FIRST));
    const form = await dialog();
    await userEvent.type(form.getByLabelText(/Alasan/), 'Teks sudah dibaca lengkap');
    await userEvent.click(form.getByRole('button', { name: 'Setujui teks ini' }));
    expect(await form.findByText(/sudah disetujui atau sudah diganti/, {}, FIRST)).toBeInTheDocument();
  });

  it('AI_OPS uses the same page but is not shown the terms, and nothing is asked about them', async () => {
    open('/staff/kontrol-simulasi', 'ops_ai_maya');
    await screen.findByRole('button', { name: 'Matikan asisten belajar' }, FIRST);
    expect(screen.queryByText('Ketentuan dan privasi')).toBeNull();
    expect(calls.some((call) => call.url.pathname.includes('/staff/legal'))).toBe(false);
  });
});

describe('Asisten belajar', () => {
  it('is switched off with a reason; the demo assistant then does not answer', async () => {
    open('/staff/kontrol-simulasi', 'ops_ai_maya');
    await userEvent.click(await screen.findByRole('button', { name: 'Matikan asisten belajar' }, FIRST));
    const form = await dialog();
    await userEvent.type(form.getByLabelText(/Alasan/), 'Jawaban sedang diperiksa ulang');
    await userEvent.click(form.getByRole('button', { name: 'Matikan asisten belajar' }));
    expect(await screen.findByText('Asisten belajar dimatikan', {}, FIRST)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Nyalakan asisten belajar' }, FIRST)).toBeInTheDocument();
    expect(sent('PUT')).toEqual(['/staff/ai/capabilities/EDUCATION']);
  });

  it('a model whose newest evaluation did not pass is not approved, and the reason is said in words', async () => {
    server.use(http.post(apiPath('/staff/ai/capabilities/EDUCATION/approval'), () => errorResponse({ status: 409, code: 'EVALUATION_NOT_PASSED', message: 'x' })));
    open('/staff/kontrol-simulasi', 'ops_ai_maya');
    await userEvent.click(await screen.findByRole('button', { name: 'Setujui model' }, FIRST));
    const form = await dialog();
    await userEvent.type(form.getByLabelText(/Alasan/), 'Hasil evaluasi sudah dibaca');
    await userEvent.click(form.getByRole('button', { name: 'Setujui model' }));
    expect(await form.findByText(/Evaluasi terbaru model ini belum lulus/, {}, FIRST)).toBeInTheDocument();
    expect(sent('POST')).toHaveLength(1);
  });

  it('TRADING_OPS uses the switches but is not shown the assistant, and nothing is asked about it', async () => {
    open('/staff/kontrol-simulasi', 'ops_trading_aji');
    await screen.findByRole('heading', { level: 3, name: 'Data pasar' }, FIRST);
    expect(screen.queryByRole('heading', { name: 'Asisten belajar' })).toBeNull();
    expect(sent('GET')).toEqual(['/staff/ops/service-controls']);
  });
});
