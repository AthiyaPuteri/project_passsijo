// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../../app/providers.jsx';
import { AppRoutes } from '../../app/routes.jsx';
import * as mockAuth from '../../mocks/auth/index.js';
import { recordConsentFor } from '../../mocks/consentState.js';
import { approvePendingApplicationFor, expireAssessmentsFor, recordAssessmentFor, setApplicationReview, submitApplicationFor } from '../../mocks/onboardingState.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { sessionOf } from '../../test/authFixtures.js';
import { LocationProbe } from '../../test/LocationProbe.jsx';
import { setupMockServer } from '../../test/mockServer.js';

/**
 * The risk questionnaire, the application and the activation (Batch 18d) through the real /onboarding route, services, transport and the per-user mock. It proves behaviour against the MOCK, not the real backend.
 * The customers here have their terms recorded by the TEST (a fixture: the production route never records them without authoritative legal text, D-04), so that the later steps can be reached without bypassing the consent step.
 */
setupMockServer();
const FIRST_RENDER_WAIT = { timeout: 5000 }; // F-26: one local wait on the first assertion of a test (a cold worker)
const PASSWORD = 'synthetic-test-password-one';
const ANSWERS = { q1: 'B', q2: 'B', q3: 'B', q4: 'B', q5: 'B' };
const risk = '*/api/v1/risk-assessments';
const applications = '*/api/v1/applications';

let requests;
const observe = ({ request }) => {
  requests.push({ path: new URL(request.url).pathname, method: request.method, headers: Object.fromEntries(request.headers.entries()) });
};
const hits = (method, path) => requests.filter((request) => request.method === method && request.path === path);
const riskPosts = () => hits('POST', '/api/v1/risk-assessments');
const applicationPosts = () => hits('POST', '/api/v1/applications');
const consentPosts = () => hits('POST', '/api/v1/me/consents');

beforeEach(() => {
  resetAuthStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  localStorage.clear();
  sessionStorage.clear();
  requests = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  vi.unstubAllEnvs();
  localStorage.clear();
  sessionStorage.clear();
});

/** A customer who registered in the mock, with a real mock session. `terms` and `assessment` are FIXTURES the test records on the server before the page opens. */
function customer({ username = 'budi.sim_01', terms = true, assessment = false } = {}) {
  const user = mockAuth.createRegisteredUser({ username, email: `${username}@example.test`, password: PASSWORD });
  const session = mockAuth.createSession({ userId: user.userId, mfaVerified: true });
  const { token } = mockAuth.issueAccessToken(session.sessionId);
  if (terms) recordConsentFor(user.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
  if (assessment) recordAssessmentFor(user.userId, { questionnaireVersion: 'SIM-RQ-3', answers: ANSWERS });
  return { profile: { ...mockAuth.toUserResponse(user), staffRoles: [] }, token, userId: user.userId };
}
function signIn(profile, token) {
  useAuthStore.getState().setSession(sessionOf(profile, { accessToken: token }));
}
function renderAt(path, { profile, token }) {
  resetAuthStoreForTests();
  signIn(profile, token);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
      <LocationProbe />
    </MemoryRouter>,
  );
}
const location = () => screen.getByTestId('location').textContent;
const radios = () => within(screen.getByRole('main')).getAllByRole('radio'); // the answers only: the ID/EN switch of the public header is a radio group too
const progress = (n) => screen.findByText(`Pertanyaan ${n} dari 5`, {}, n === 1 ? FIRST_RENDER_WAIT : undefined);

/** Answers every question with its second option (B) and presses the last button. Stops before sending when `send` is false. */
async function answerAll(user, { send = true } = {}) {
  for (let step = 1; step <= 5; step += 1) {
    await screen.findByText(`Pertanyaan ${step} dari 5`);
    await user.click(radios()[1]);
    if (step < 5) await user.click(screen.getByRole('button', { name: 'Lanjut' }));
  }
  if (send) await user.click(screen.getByRole('button', { name: 'Kirim jawaban' }));
}
const applyButton = () => screen.getByRole('button', { name: 'Ajukan akun simulasi' });
const activeHeading = () => screen.findByRole('heading', { name: 'Akun simulasi Anda aktif' });
const applicationHeading = (options) => screen.findByRole('heading', { name: 'Ajukan akun simulasi' }, options);

describe('the risk questionnaire step', () => {
  it('is reached only when the SERVER reports the terms accepted, and draws the questions the server gave', async () => {
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    expect(await progress(1)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Apa tujuan utama Anda berlatih berinvestasi?' })).toBeInTheDocument();
    expect(radios()).toHaveLength(3);
    expect(screen.getByText('Pertumbuhan yang seimbang')).toBeInTheDocument();
    expect(riskPosts()).toEqual([]);
    expect(consentPosts()).toEqual([]);
    expect(hits('GET', '/api/v1/risk-questionnaire')).toHaveLength(1);
  });

  it('without the terms the customer stays at the (blocked) consent step: no questionnaire is read', async () => {
    const { profile, token } = customer({ terms: false });
    renderAt('/onboarding', { profile, token });
    expect(await screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' }, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Setujui dan lanjutkan' })).toBeDisabled();
    expect(hits('GET', '/api/v1/risk-questionnaire')).toEqual([]);
    expect(hits('GET', '/api/v1/risk-assessments')).toEqual([]);
  });

  it('shows the progress in words and as a progressbar, and "Lanjut" waits for an answer', async () => {
    const user = userEvent.setup();
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    const bar = screen.getByRole('progressbar', { name: 'Kemajuan pertanyaan' });
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
    expect(bar).toHaveAttribute('aria-valuetext', 'Pertanyaan 1 dari 5');
    expect(screen.getByRole('button', { name: 'Lanjut' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kembali' })).toBeDisabled();
    expect(screen.getByText('Pilih satu jawaban untuk melanjutkan')).toBeInTheDocument();
    await user.click(radios()[0]);
    expect(radios()[0]).toBeChecked();
    expect(screen.getByRole('button', { name: 'Lanjut' })).toBeEnabled();
  });

  it('exactly one answer per question, with the keyboard: arrows move and choose inside the group', async () => {
    const user = userEvent.setup();
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await user.click(radios()[0]);
    await user.keyboard('{ArrowDown}');
    expect(radios().filter((radio) => radio.checked)).toHaveLength(1);
    expect(radios()[1]).toBeChecked();
    expect(radios()[1]).toHaveFocus();
  });

  it('moves focus to the new question and keeps the answers when going back and forth', async () => {
    const user = userEvent.setup();
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await user.click(radios()[2]);
    await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    await progress(2);
    expect(screen.getByRole('heading', { level: 2, name: 'Berapa lama Anda berencana menyimpan investasi?' })).toHaveFocus();
    await user.click(radios()[0]);
    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    await progress(1);
    expect(radios()[2]).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    await progress(2);
    expect(radios()[0]).toBeChecked();
  });

  it('"Kirim jawaban" is on the last question only and needs every question answered', async () => {
    const user = userEvent.setup();
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    expect(screen.queryByRole('button', { name: 'Kirim jawaban' })).not.toBeInTheDocument();
    await answerAll(user, { send: false });
    expect(screen.getByRole('button', { name: 'Kirim jawaban' })).toBeEnabled();
    expect(riskPosts()).toEqual([]);
  });

  it('sends ONE bearer POST with the SHOWN version and exactly the chosen codes, no extra header and no storage; the SERVER scores', async () => {
    const user = userEvent.setup();
    const bodies = [];
    server.use(http.post(risk, async ({ request }) => { bodies.push(await request.clone().json()); }));
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    expect(await applicationHeading()).toBeInTheDocument();
    expect(riskPosts()).toHaveLength(1);
    expect(bodies).toEqual([{ questionnaireVersion: 'SIM-RQ-3', answers: ANSWERS }]);
    expect(riskPosts()[0].headers.authorization).toBe(`Bearer ${token}`);
    expect(riskPosts()[0].headers['idempotency-key']).toBeUndefined();
    expect(screen.getByText(/Moderat/)).toBeInTheDocument();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(hits('GET', '/api/v1/risk-assessments').length).toBeGreaterThanOrEqual(2);
  });

  it('a double click on "Kirim jawaban" sends ONE request', async () => {
    const user = userEvent.setup();
    const started = Promise.withResolvers();
    const gate = Promise.withResolvers();
    server.use(http.post(risk, async () => { started.resolve(); await gate.promise; }));
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    await started.promise;
    await user.click(screen.getByRole('button', { name: /Mengirim/ }));
    await user.keyboard('{Enter}');
    gate.resolve();
    await applicationHeading();
    expect(riskPosts()).toHaveLength(1);
  });

  it('409 QUESTIONNAIRE_OUTDATED reloads the questionnaire and says so; the answers that still fit stay', async () => {
    const user = userEvent.setup();
    server.use(http.post(risk, () => HttpResponse.json({ error: { code: 'QUESTIONNAIRE_OUTDATED', message: 'raw', details: { currentVersion: 'SIM-RQ-4' }, requestId: 'r' } }, { status: 409 }), { once: true }));
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    expect(await screen.findByText(/Pertanyaan diperbarui saat Anda mengisi/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('raw');
    await waitFor(() => expect(hits('GET', '/api/v1/risk-questionnaire')).toHaveLength(2));
    expect(radios()[1]).toBeChecked();
    expect(riskPosts()).toHaveLength(1);
  });

  it('400 reloads the questionnaire too, and shows its own words, not the server\'s', async () => {
    const user = userEvent.setup();
    server.use(http.post(risk, () => HttpResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'SERVER-ONLY', details: [{ location: 'body', field: 'answers.q1', issue: 'UNKNOWN_OPTION', message: 'SERVER-DETAIL' }], requestId: 'r' } }, { status: 400 }), { once: true }));
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    expect(await screen.findByText(/Server tidak menerima jawaban ini/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/SERVER-ONLY|SERVER-DETAIL/);
  });

  it('a lost answer, when the server DID record it: proven by the read-back, still one POST, on to the application', async () => {
    const user = userEvent.setup();
    const { profile, token, userId } = customer();
    server.use(http.post(risk, () => { recordAssessmentFor(userId, { questionnaireVersion: 'SIM-RQ-3', answers: ANSWERS }); return HttpResponse.error(); }));
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    expect(await applicationHeading()).toBeInTheDocument();
    expect(riskPosts()).toHaveLength(1);
  });

  it('a lost answer, when nothing was recorded: "Belum pasti" with "Periksa lagi" (a READ); the answers stay; nothing is sent again by itself', async () => {
    const user = userEvent.setup();
    server.use(http.post(risk, () => HttpResponse.error()));
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    expect(await screen.findByText(/Belum dapat dipastikan apakah jawaban Anda tercatat/)).toBeInTheDocument();
    expect(screen.getByText(/Belum pasti:/)).toBeInTheDocument();
    expect(riskPosts()).toHaveLength(1);
    expect(radios()[1]).toBeChecked();
    const reads = hits('GET', '/api/v1/risk-assessments').length;
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await screen.findByText(/Daftar hasil di server belum menunjukkan jawaban Anda/)).toBeInTheDocument();
    expect(hits('GET', '/api/v1/risk-assessments').length).toBeGreaterThan(reads);
    expect(riskPosts()).toHaveLength(1);
  });

  it('a read-back that does not show the result: a mismatch, never "recorded"', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(risk, () => HttpResponse.json({ assessmentId: 9, questionnaireVersion: 'SIM-RQ-3', scoringVersion: 'SIM-RS-3', answers: ANSWERS, score: 50, riskBand: 'MODERATE', completedAt: '2026-12-18T03:00:00Z', validUntil: '2027-12-18T03:00:00Z', status: 'CURRENT', supersedesAssessmentId: null }, { status: 201 })),
      http.get(risk, () => HttpResponse.json({ data: [] })),
    );
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    expect(await screen.findByText(/Server tidak menunjukkan hasil dengan jawaban Anda/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ajukan akun simulasi' })).not.toBeInTheDocument();
  });

  it('a result the server already holds as CURRENT: straight to the application (no questionnaire read)', async () => {
    const { profile, token } = customer({ assessment: true });
    renderAt('/onboarding', { profile, token });
    expect(await applicationHeading(FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(hits('GET', '/api/v1/risk-questionnaire')).toEqual([]);
  });

  it('an EXPIRED result: the questionnaire again, with a note', async () => {
    const { profile, token, userId } = customer({ assessment: true });
    expireAssessmentsFor(userId);
    renderAt('/onboarding', { profile, token });
    expect(await progress(1)).toBeInTheDocument();
    expect(screen.getByText(/Profil risiko Anda yang terakhir sudah kedaluwarsa/)).toBeInTheDocument();
  });

  it('a questionnaire that fails to load: an error with a retry; an empty one is refused, nothing is invented', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(http.get('*/api/v1/risk-questionnaire', () => {
      calls += 1;
      return calls === 1 ? HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw', details: [], requestId: 'r' } }, { status: 503 }) : HttpResponse.json({ questionnaireVersion: 'SIM-RQ-3', questions: [] });
    }));
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    expect(await screen.findByText('Pertanyaan profil risiko tidak dapat dimuat', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    await waitFor(() => expect(calls).toBe(2));
    expect(await screen.findByText('Pertanyaan profil risiko tidak dapat dimuat')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('radio')).not.toBeInTheDocument();
  });

  it('logout while the answer is on the wire: the late answer is discarded, nothing is drawn for the new context', async () => {
    const user = userEvent.setup();
    const started = Promise.withResolvers();
    const gate = Promise.withResolvers();
    server.use(http.post(risk, async () => { started.resolve(); await gate.promise; return HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'late', details: [], requestId: 'r' } }, { status: 500 }); }));
    const { profile, token } = customer();
    renderAt('/onboarding', { profile, token });
    await progress(1);
    await answerAll(user);
    await started.promise;
    const reads = hits('GET', '/api/v1/risk-assessments').length;
    act(() => { useAuthStore.getState().markAnonymous(); });
    gate.resolve();
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect(screen.queryByText(/Belum dapat dipastikan|Jawaban belum dapat dicatat/)).not.toBeInTheDocument();
    expect(hits('GET', '/api/v1/risk-assessments').length).toBe(reads);
    expect(riskPosts()).toHaveLength(1);
  });
});

describe('the application step', () => {
  async function openApplication(options) {
    const made = customer({ assessment: true, ...options });
    renderAt('/onboarding', { profile: made.profile, token: made.token });
    await applicationHeading(FIRST_RENDER_WAIT);
    return made;
  }

  it('shows only what the server confirmed, and NO starting balance; nothing is sent on mount', async () => {
    await openApplication();
    expect(screen.getByText('Simulasi, uang virtual')).toBeInTheDocument();
    expect(screen.getByText('Disetujui, versi 1')).toBeInTheDocument();
    expect(screen.getByText(/Moderat/)).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent(/berlaku sampai .*\d{4}/); // the validity is an instant, shown as one
    expect(screen.queryByText(/Waktu tidak valid/)).not.toBeInTheDocument();
    expect(screen.getByText('Tampil setelah akun aktif')).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent(/Rp\s?\d/);
    expect(applicationPosts()).toEqual([]);
    expect(applyButton()).toBeEnabled();
  });

  it('submits ONE application with exactly ONE Idempotency-Key (a UUID), then shows the activation from the server: account, run number, cash', async () => {
    const user = userEvent.setup();
    const bodies = [];
    server.use(http.post(applications, async ({ request }) => { bodies.push(await request.clone().json()); }));
    await openApplication();
    await user.click(applyButton());
    expect(await activeHeading()).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
    expect(bodies).toEqual([{}]);
    expect(applicationPosts()[0].headers['idempotency-key']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(screen.getByText('Akun aktif')).toBeInTheDocument();
    expect(screen.getByText('Akun Simulasi')).toBeInTheDocument();
    expect(screen.getByText('Run ke-1')).toBeInTheDocument();
    expect(await screen.findByText('Rp100.000.000,00')).toBeInTheDocument();
    expect(screen.getByText(/Uang virtual\. Per/)).toBeInTheDocument();
    expect(requests.some((request) => /\/api\/v1\/accounts\/\d+\/cash$/.test(request.path))).toBe(true);
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(location()).toBe('/onboarding');
  });

  it('sends the optional account name, and refuses one that is too long without sending', async () => {
    const user = userEvent.setup();
    const bodies = [];
    server.use(http.post(applications, async ({ request }) => { bodies.push(await request.clone().json()); }));
    await openApplication();
    await user.type(screen.getByLabelText(/Nama akun/), 'x'.repeat(81));
    expect(applyButton()).toBeDisabled();
    expect(screen.getAllByText('Nama akun maksimal 80 karakter').length).toBeGreaterThan(0);
    await user.clear(screen.getByLabelText(/Nama akun/));
    await user.type(screen.getByLabelText(/Nama akun/), 'Akun Latihan');
    await user.click(applyButton());
    expect(await screen.findByText('Akun Latihan')).toBeInTheDocument();
    expect(bodies).toEqual([{ accountLabel: 'Akun Latihan' }]);
  });

  it('"Buka Beranda" goes to /app, and the Beranda reads the customer\'s OWN account (not the demo account, not onboarding again)', async () => {
    const user = userEvent.setup();
    await openApplication();
    await user.click(applyButton());
    await user.click(await screen.findByRole('button', { name: 'Buka Beranda' }));
    await waitFor(() => expect(location()).toBe('/app'));
    await screen.findByRole('navigation', { name: 'Navigasi utama' });
    await waitFor(() => expect(requests.some((request) => /\/api\/v1\/accounts\/\d+\/performance$/.test(request.path))).toBe(true));
    expect(requests.some((request) => /\/api\/v1\/accounts\/1\//.test(request.path))).toBe(false);
    expect(location()).toBe('/app');
  });

  it('a double click sends ONE request, with one key', async () => {
    const user = userEvent.setup();
    const started = Promise.withResolvers();
    const gate = Promise.withResolvers();
    server.use(http.post(applications, async () => { started.resolve(); await gate.promise; }));
    await openApplication();
    await user.click(applyButton());
    await started.promise;
    expect(screen.getByRole('button', { name: /Mengajukan/ })).toHaveAttribute('aria-busy', 'true');
    await user.click(screen.getByRole('button', { name: /Mengajukan/ }));
    await user.keyboard('{Enter}');
    gate.resolve();
    await activeHeading();
    expect(applicationPosts()).toHaveLength(1);
  });

  it('a lost answer, when the server DID create it: reconciled by GET /applications and GET /accounts, ONE POST, then the activation', async () => {
    const user = userEvent.setup();
    const made = await openApplication();
    server.use(http.post(applications, ({ request }) => {
      submitApplicationFor(made.userId, { key: request.headers.get('idempotency-key'), body: {} });
      return HttpResponse.error();
    }));
    await user.click(applyButton());
    expect(await activeHeading()).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
    expect(hits('GET', '/api/v1/applications').length).toBeGreaterThanOrEqual(2);
  });

  it('a lost answer, when nothing was created: "Belum pasti", NO button that sends again, only "Periksa lagi" (a READ); the same intent, no new key', async () => {
    const user = userEvent.setup();
    server.use(http.post(applications, () => HttpResponse.error()));
    await openApplication();
    await user.click(applyButton());
    expect(await screen.findByText(/Belum dapat dipastikan apakah pengajuan Anda diterima/)).toBeInTheDocument();
    expect(screen.getByText(/Belum pasti:/)).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
    expect(applyButton()).toBeDisabled();
    expect(screen.getByText(/Hasil pengajuan sebelumnya belum pasti/)).toBeInTheDocument();
    await user.click(applyButton());
    const reads = hits('GET', '/api/v1/applications').length;
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await screen.findByText(/Server belum menunjukkan pengajuan atau akun Anda/)).toBeInTheDocument();
    expect(hits('GET', '/api/v1/applications').length).toBeGreaterThan(reads);
    expect(applicationPosts()).toHaveLength(1);
    expect(applyButton()).toBeDisabled();
  });

  it('an unclear outcome that the server settles later: "Periksa lagi" finds the account and shows the activation (still one POST)', async () => {
    const user = userEvent.setup();
    const made = await openApplication();
    server.use(http.post(applications, () => HttpResponse.error()));
    await user.click(applyButton());
    await screen.findByText(/Belum dapat dipastikan apakah pengajuan Anda diterima/);
    submitApplicationFor(made.userId, { key: applicationPosts()[0].headers['idempotency-key'], body: {} });
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await activeHeading()).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
  });

  it('a 5xx with its own envelope is NOT "not created": it is read back (here: nothing created) and stays unclear', async () => {
    const user = userEvent.setup();
    server.use(http.post(applications, () => HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'raw', details: [], requestId: 'r' } }, { status: 500 })));
    await openApplication();
    await user.click(applyButton());
    expect(await screen.findByText(/Belum dapat dipastikan apakah pengajuan Anda diterima/)).toBeInTheDocument();
    expect(screen.queryByText(/Tidak ada akun yang dibuat|belum dibuat/)).not.toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
  });

  it.each([
    ['TERMS_NOT_ACCEPTED', 403, /Server belum mencatat persetujuan ketentuan Anda\. Tidak ada akun yang dibuat\./],
    ['RISK_PROFILE_REQUIRED', 403, /Server belum memiliki profil risiko Anda\. Tidak ada akun yang dibuat\./],
    ['RISK_PROFILE_EXPIRED', 403, /Profil risiko Anda sudah kedaluwarsa/],
    ['IDEMPOTENCY_KEY_REUSED', 409, /kunci yang sama/],
  ])('%s: the server\'s refusal in our words; the intent ends, so the next press is a NEW intent with a NEW key', async (code, status, text) => {
    const user = userEvent.setup();
    server.use(http.post(applications, () => HttpResponse.json({ error: { code, message: 'SERVER TEXT', details: [], requestId: 'r' } }, { status }), { once: true }));
    await openApplication();
    await user.click(applyButton());
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('SERVER TEXT');
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await user.click(applyButton());
    expect(await activeHeading()).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(2);
    expect(applicationPosts()[0].headers['idempotency-key']).not.toBe(applicationPosts()[1].headers['idempotency-key']);
  });

  it('409 ACCOUNT_ALREADY_EXISTS (made elsewhere): the server\'s lists are read and the customer, who now has an account, goes to /app', async () => {
    const user = userEvent.setup();
    const made = await openApplication();
    server.use(http.post(applications, () => {
      submitApplicationFor(made.userId, { key: '0d1b6f0c-3a52-4c0e-8d27-0f9e2f7d4a55', body: {} });
      return HttpResponse.json({ error: { code: 'ACCOUNT_ALREADY_EXISTS', message: 'raw', details: [], requestId: 'r' } }, { status: 409 });
    }));
    await user.click(applyButton());
    await waitFor(() => expect(location()).toBe('/app'));
  });

  it('an application the server holds but has not decided: its status in words, NOT approved, no account, no cash', async () => {
    const user = userEvent.setup();
    setApplicationReview(true);
    await openApplication();
    await user.click(applyButton());
    expect(await screen.findByRole('heading', { name: 'Pengajuan Anda belum diputuskan' })).toBeInTheDocument();
    expect(screen.getByText('Sedang ditinjau')).toBeInTheDocument();
    expect(screen.queryByText('Akun aktif')).not.toBeInTheDocument();
    expect(screen.queryByText('Kas settle')).not.toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent(/Rp\s?\d/);
    expect(applicationPosts()).toHaveLength(1);
  });

  it('after the server approves it, "Periksa lagi" shows the activation', async () => {
    const user = userEvent.setup();
    setApplicationReview(true);
    const made = await openApplication();
    await user.click(applyButton());
    await screen.findByRole('heading', { name: 'Pengajuan Anda belum diputuskan' });
    setApplicationReview(false);
    approvePendingApplicationFor(made.userId);
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await activeHeading()).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
  });

  it('a reload with an undecided application: the page is derived from the server, so it shows the pending state (no local memory)', async () => {
    const user = userEvent.setup();
    setApplicationReview(true);
    const made = await openApplication();
    await user.click(applyButton());
    await screen.findByRole('heading', { name: 'Pengajuan Anda belum diputuskan' });
    document.body.innerHTML = '';
    renderAt('/onboarding', { profile: made.profile, token: made.token });
    expect(await screen.findByRole('heading', { name: 'Pengajuan Anda belum diputuskan' }, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
  });

  it('APPROVED but the account is not readable yet: a verification state, not "active"; "Periksa lagi" finds it', async () => {
    const user = userEvent.setup();
    let hide = true;
    await openApplication();
    server.use(http.get('*/api/v1/accounts', ({ request }) => (hide && new URL(request.url).pathname === '/api/v1/accounts' ? HttpResponse.json({ data: [] }) : undefined)));
    await user.click(applyButton());
    expect(await screen.findByText(/Pengajuan Anda disetujui, tetapi akun simulasinya belum terbaca/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Akun simulasi Anda aktif' })).not.toBeInTheDocument();
    hide = false;
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await activeHeading()).toBeInTheDocument();
    expect(applicationPosts()).toHaveLength(1);
  });

  it('the cash cannot be read: it says so with a retry; it shows no default and no design figure', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(http.get(/\/api\/v1\/accounts\/\d+\/cash$/, () => {
      calls += 1;
      return calls === 1 ? HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw', details: [], requestId: 'r' } }, { status: 503 }) : undefined;
    }));
    await openApplication();
    await user.click(applyButton());
    expect(await screen.findByText('Kas belum dapat dibaca dari server')).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent(/Rp\s?\d/);
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await screen.findByText('Rp100.000.000,00')).toBeInTheDocument();
  });

  it('the answer says created but the server\'s list does not show it: a mismatch, not "active"', async () => {
    const user = userEvent.setup();
    await openApplication();
    server.use(http.get(applications, () => HttpResponse.json({ data: [] })));
    await user.click(applyButton());
    expect(await screen.findByText(/Daftar pengajuan di server tidak menunjukkan pengajuan yang baru dikirim/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Akun simulasi Anda aktif' })).not.toBeInTheDocument();
  });

  it('another customer who signs in does not inherit this one\'s onboarding: the new session is read afresh', async () => {
    await openApplication();
    const second = customer({ username: 'second_one', terms: false });
    act(() => { signIn(second.profile, second.token); });
    expect(await screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ajukan akun simulasi' })).not.toBeInTheDocument();
  });

  it('keeps nothing in the browser, and the deferred first-order guide is not offered (D-12)', async () => {
    const user = userEvent.setup();
    await openApplication();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    await user.click(applyButton());
    await activeHeading();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(screen.queryByText(/Baca panduan order pertama/)).not.toBeInTheDocument();
  });
});
