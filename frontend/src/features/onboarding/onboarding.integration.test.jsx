// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../../app/providers.jsx';
import { AppRoutes } from '../../app/routes.jsx';
import * as mockAuth from '../../mocks/auth/index.js';
import { publishPolicyVersion, recordConsentFor } from '../../mocks/consentState.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { CUSTOMER, STAFF, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { LocationProbe } from '../../test/LocationProbe.jsx';
import { OnboardingPage } from './OnboardingPage.jsx';
import { useActivationCash } from './useActivationCash.js';
import { useApplicationSubmission } from './useApplicationSubmission.js';
import { useConsentAcceptance } from './useConsentAcceptance.js';
import { useOnboardingState } from './useOnboardingState.js';
import { useRiskAssessment } from './useRiskAssessment.js';
import { maskEmail } from '../../utils/credentialMask.js';

/**
 * Onboarding step 1 (Batch 18c) through the real routes, services and the ownership-aware mock. It proves behaviour against the MOCK, not the real backend. The terms below are a synthetic fixture, NOT legal text, and
 * "the capability" tests render the step with a fake `content` that no route supplies (features/legal/useLegalText.js has the real source).
 */
setupMockServer();
const FIRST_RENDER_WAIT = { timeout: 5000 }; // F-26: one local wait on the first assertion of a test (a cold worker)
const consentsPath = '*/api/v1/me/consents';
const FAKE_CONTENT = { title: 'Dokumen uji, bukan teks hukum', text: 'Teks sintetis hanya untuk menguji perilaku tombol.' };
const PASSWORD = 'synthetic-test-password-one';

let requests;
const observe = ({ request }) => {
  requests.push({ path: new URL(request.url).pathname, method: request.method, headers: Object.fromEntries(request.headers.entries()), body: null });
};
const hits = (method, path) => requests.filter((request) => request.method === method && request.path === path);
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

/** A customer who registered in the mock, with a REAL mock session and token (so the mock knows who is asking). */
function registeredCustomer(username = 'budi.sim_01') {
  const user = mockAuth.createRegisteredUser({ username, email: `${username}@example.test`, password: PASSWORD });
  const session = mockAuth.createSession({ userId: user.userId, mfaVerified: true });
  const { token } = mockAuth.issueAccessToken(session.sessionId);
  return { profile: { ...mockAuth.toUserResponse(user), staffRoles: [] }, token, userId: user.userId };
}
function signIn(profile, token) {
  useAuthStore.getState().setSession(sessionOf(profile, token ? { accessToken: token } : {}));
}
function renderAt(path, { profile = null, token } = {}) {
  resetAuthStoreForTests();
  if (profile) signIn(profile, token);
  else useAuthStore.getState().markAnonymous();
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
const onboardingHeading = () => screen.findByRole('heading', { level: 1, name: 'Siapkan akun simulasi' }, FIRST_RENDER_WAIT);

describe('D-05: /app goes to /onboarding only when the server CONFIRMED there is no account', () => {
  it('a newly registered customer at /app is sent to /onboarding, and no account-scoped request is made', async () => {
    const { profile, token } = registeredCustomer();
    renderAt('/app', { profile, token });
    await onboardingHeading();
    expect(location()).toBe('/onboarding');
    expect(requests.filter((request) => /\/api\/v1\/(accounts\/|orders|documents)/.test(request.path))).toEqual([]);
  });

  it.each(['/app/orders', '/app/portfolio', '/app/documents', '/app/watchlists'])('%s is NOT redirected: it keeps its own no-account state', async (path) => {
    const { profile, token } = registeredCustomer();
    renderAt(path, { profile, token });
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect(location()).toBe(path);
  });

  it('a customer who has an account stays at /app', async () => {
    renderAt('/app', { profile: CUSTOMER });
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect(location()).toBe('/app');
  });

  it('a customer who has an account is sent from /onboarding to /app, and no consent is read', async () => {
    renderAt('/onboarding', { profile: CUSTOMER });
    await waitFor(() => expect(location()).toBe('/app'), FIRST_RENDER_WAIT);
    expect(hits('GET', '/api/v1/me/consents')).toEqual([]);
  });

  it('when the accounts read FAILS, /app is not redirected (a failed read is not "no account")', async () => {
    server.use(http.get('*/api/v1/accounts', () => HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw', details: [], requestId: 'r' } }, { status: 503 })));
    renderAt('/app', { profile: CUSTOMER });
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect(location()).toBe('/app');
  });

  it('while the accounts read has not answered, /app is not redirected either', async () => {
    const gate = Promise.withResolvers();
    server.use(http.get('*/api/v1/accounts', async () => { await gate.promise; return HttpResponse.json({ data: [] }); }));
    const { profile, token } = registeredCustomer();
    renderAt('/app', { profile, token });
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    expect(location()).toBe('/app');
    gate.resolve();
    await waitFor(() => expect(location()).toBe('/onboarding'));
  });

  it('does not loop: /app -> /onboarding settles, with a bounded number of reads', async () => {
    const { profile, token } = registeredCustomer();
    renderAt('/app', { profile, token });
    await onboardingHeading();
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    expect(location()).toBe('/onboarding');
    expect(hits('GET', '/api/v1/accounts').length).toBeLessThanOrEqual(2);
  });
});

describe('who may enter', () => {
  it('a staff session never enters customer onboarding, and reads nothing for it', async () => {
    renderAt('/onboarding', { profile: STAFF });
    expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses' }, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Siapkan akun simulasi' })).not.toBeInTheDocument();
    expect(hits('GET', '/api/v1/accounts')).toEqual([]);
    expect(hits('GET', '/api/v1/me/consents')).toEqual([]);
  });

  it('an anonymous visitor does not enter: they go to sign in, and nothing is read', async () => {
    renderAt('/onboarding');
    await waitFor(() => expect(location()).toMatch(/^\/login/), FIRST_RENDER_WAIT);
    expect(screen.queryByRole('heading', { name: 'Siapkan akun simulasi' })).not.toBeInTheDocument();
    expect(hits('GET', '/api/v1/accounts')).toEqual([]);
  });

  it('shows who is signed in and "Keluar", not "Belum punya akun? Daftar"', async () => {
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding', { profile, token });
    await onboardingHeading();
    expect(screen.getByText(`Masuk sebagai ${maskEmail(profile.email)}`)).toBeInTheDocument(); // masked in the header
    expect(screen.queryByText(`Masuk sebagai ${profile.email}`)).toBeNull();
    expect(screen.getByRole('button', { name: 'Keluar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Daftar' })).not.toBeInTheDocument();
  });

  it('another account signing in does not inherit the onboarding data of the first: the new session is read afresh', async () => {
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding', { profile, token });
    await screen.findByText('Ketentuan Layanan', {}, FIRST_RENDER_WAIT);
    act(() => { signIn(CUSTOMER); }); // the demo customer, who has an account
    await waitFor(() => expect(location()).toBe('/app'));
    expect(screen.queryByText('Ketentuan Layanan')).not.toBeInTheDocument();
  });
});

describe('the read states (never read as "no account")', () => {
  it('a failed accounts read: an error with a retry, no consent step; retrying asks again and continues', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(http.get('*/api/v1/accounts', () => {
      calls += 1;
      return calls === 1 ? HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw', details: [], requestId: 'r-1' } }, { status: 503 }) : HttpResponse.json({ data: [] });
    }));
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding', { profile, token });
    expect(await screen.findByText('Langkah persiapan tidak dapat dimuat', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(screen.queryByText('Ketentuan Layanan')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('raw');
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('Ketentuan Layanan')).toBeInTheDocument();
  });

  it('a failed consents read: an error with a retry', async () => {
    server.use(http.get(consentsPath, () => HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw', details: [], requestId: 'r-2' } }, { status: 503 })));
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding', { profile, token });
    expect(await screen.findByText('Langkah persiapan tidak dapat dimuat', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument();
  });

  it('no terms policy listed: it says so and offers nothing to accept', async () => {
    server.use(http.get(consentsPath, () => HttpResponse.json({ data: [] })));
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding', { profile, token });
    expect(await screen.findByText('Ketentuan belum dapat ditampilkan', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Setujui dan lanjutkan' })).not.toBeInTheDocument();
  });

  it('terms already accepted on the current version: the step moves on to the risk questionnaire (Batch 18d), and no account is claimed', async () => {
    const { profile, token, userId } = registeredCustomer();
    recordConsentFor(userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
    renderAt('/onboarding', { profile, token });
    expect(await screen.findByText('Pertanyaan 1 dari 5', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Setujui dan lanjutkan' })).not.toBeInTheDocument();
    expect(screen.getByText('Selesai')).toBeInTheDocument();
    expect(screen.getByText('Sedang diisi')).toBeInTheDocument();
    expect(screen.getAllByText('Belum dimulai')).toHaveLength(2);
    expect(location()).toBe('/onboarding');
  });
});

describe('the consent step while no text is approved: nothing can be accepted (D-04)', () => {
  beforeEach(() => {
    server.use(http.get('*/api/v1/legal', () => HttpResponse.json({ error: { code: 'LEGAL_TEXT_NOT_PUBLISHED', message: 'x' } }, { status: 404 })));
  });
  async function openStep() {
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding', { profile, token });
    await screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' }, FIRST_RENDER_WAIT);
  }

  it('shows the policy metadata the SERVER listed, in words, with no legal wording of its own', async () => {
    await openStep();
    expect(screen.getByText('Ketentuan Layanan')).toBeInTheDocument();
    expect(screen.getByText('Belum ada keputusan')).toBeInTheDocument();
    expect(screen.getByText('Versi')).toBeInTheDocument();
    expect(screen.getByText('Diterbitkan')).toBeInTheDocument();
    expect(screen.queryByText('Waktu tidak valid')).not.toBeInTheDocument(); // the publication time is an instant, shown as one
    expect(screen.getByText(/Isi ketentuan belum tersedia di versi ini, sehingga persetujuan belum dapat dicatat\./)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Langkah persiapan akun' })).toBeInTheDocument();
    expect(screen.getByText('Sedang diisi')).toBeInTheDocument();
  });

  it('has NO acceptance checkbox, no privacy policy, no marketing e-mail, no terms link', async () => {
    await openStep();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/Kebijakan privasi/)).not.toBeInTheDocument();
    expect(screen.queryByText(/email ringkasan riset/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /baca/i })).not.toBeInTheDocument();
  });

  it('the acceptance button is DISABLED, and the reason is written next to it and linked with aria-describedby', async () => {
    await openStep();
    const button = screen.getByRole('button', { name: 'Setujui dan lanjutkan' });
    expect(button).toBeDisabled();
    const reason = document.getElementById(button.getAttribute('aria-describedby'));
    expect(reason).toHaveTextContent(/Belum bisa dilanjutkan: teks ketentuan yang resmi belum tersedia/);
  });

  it('there is no way round it: clicking, Enter, the address or the hash records nothing', async () => {
    const user = userEvent.setup();
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding?konten=tersedia&setuju=1&accept=1#setuju', { profile, token });
    await screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' }, FIRST_RENDER_WAIT);
    const button = screen.getByRole('button', { name: 'Setujui dan lanjutkan' });
    expect(button).toBeDisabled();
    await user.click(button);
    button.focus();
    await user.keyboard('{Enter}{ }');
    await user.keyboard('{Enter}');
    expect(consentPosts()).toEqual([]);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('keyboard: the disabled button is skipped by Tab (the reason is text, not a trap), and "Keluar" stays reachable', async () => {
    const user = userEvent.setup();
    await openStep();
    await user.tab();
    const focusable = [];
    for (let step = 0; step < 6; step += 1) {
      if (document.activeElement && document.activeElement !== document.body) focusable.push(document.activeElement.textContent?.trim());
      await user.tab();
    }
    expect(focusable).not.toContain('Setujui dan lanjutkan');
    expect(focusable).toContain('Keluar');
  });

  it('reads the accounts and the consents once each and sends no write', async () => {
    await openStep();
    expect(hits('GET', '/api/v1/accounts')).toHaveLength(1);
    expect(hits('GET', '/api/v1/me/consents')).toHaveLength(1);
    expect(requests.filter((request) => request.method !== 'GET')).toEqual([]);
  });
});

describe('the consent step and the version of the text', () => {
  const heading = () => screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' }, FIRST_RENDER_WAIT);
  it('a text of another version than the server lists is not shown and can not be accepted', async () => {
    const { profile, token } = registeredCustomer();
    const legal = await (await fetch(`${window.location.origin}/api/v1/legal`)).json();
    server.use(http.get('*/api/v1/legal', () => HttpResponse.json({ ...legal, version: legal.version + 1 })));
    renderAt('/onboarding', { profile, token });
    await heading();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Setujui dan lanjutkan' })).toBeDisabled();
  });

  it('a text that can not be read is an error with a retry, never a statement that there is none', async () => {
    const user = userEvent.setup();
    const { profile, token } = registeredCustomer();
    server.use(http.get('*/api/v1/legal', () => HttpResponse.json({ error: { code: 'DATABASE_BUSY', message: 'x' } }, { status: 503 }), { once: true }));
    renderAt('/onboarding', { profile, token });
    const retry = await screen.findByRole('button', { name: 'Coba lagi' }, FIRST_RENDER_WAIT);
    expect(screen.queryByText(/belum tersedia/)).not.toBeInTheDocument();
    await user.click(retry);
    await heading();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });
});

describe('the consent step in the demo: a marked draft of the terms (D-04, revised 2026-12-22)', () => {
  async function openStep() {
    const { profile, token } = registeredCustomer();
    renderAt('/onboarding', { profile, token });
    await screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' }, FIRST_RENDER_WAIT);
  }

  it('says it is a draft in the notice, the title and the tick, and records nothing before the customer agrees', async () => {
    await openStep();
    expect(screen.getByText(/adalah draf untuk situs demo dan belum disetujui tim hukum/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Ketentuan Layanan (draf)' })).toHaveTextContent(/BIONS adalah simulasi/);
    expect(screen.getByRole('checkbox')).toHaveAccessibleName('Saya sudah membaca dan menyetujui Ketentuan Layanan (draf) versi 1');
    expect(screen.getByRole('button', { name: 'Setujui dan lanjutkan' })).toBeDisabled();
    expect(consentPosts()).toEqual([]);
  });

  it('agreeing records ONE consent and opens the risk profile', async () => {
    const user = userEvent.setup();
    await openStep();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Setujui dan lanjutkan' }));
    expect(await screen.findByText('Pertanyaan 1 dari 5', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(consentPosts()).toHaveLength(1);
  });
});

describe('the capability, with a fake text no route supplies (the service and the screen, not an approved consent)', () => {
  function Harness({ content = FAKE_CONTENT }) {
    const onboarding = useOnboardingState();
    const consent = useConsentAcceptance({ terms: onboarding.terms, contentAvailable: content !== null, refresh: onboarding.refreshConsents });
    const risk = useRiskAssessment({ enabled: onboarding.state === 'readyForRiskAssessment', refresh: onboarding.refreshJourney });
    const application = useApplicationSubmission({ refresh: onboarding.refreshJourney });
    const cash = useActivationCash(null);
    return <OnboardingPage onboarding={onboarding} content={content} consent={consent} risk={risk} application={application} cash={cash} onOpenDashboard={() => {}} />;
  }
  async function openHarness({ content } = {}) {
    const customer = registeredCustomer();
    resetAuthStoreForTests();
    signIn(customer.profile, customer.token);
    render(<Harness content={content} />);
    await screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' }, FIRST_RENDER_WAIT);
    return customer;
  }
  const checkbox = () => screen.getByRole('checkbox', { name: /Saya sudah membaca dan menyetujui/ });
  const accept = () => screen.getByRole('button', { name: 'Setujui dan lanjutkan' });

  it('shows the text and a checkbox about THAT title and version; the button waits for the box', async () => {
    const user = userEvent.setup();
    await openHarness();
    expect(screen.getByText(FAKE_CONTENT.text)).toBeInTheDocument();
    expect(checkbox()).toHaveAccessibleName(`Saya sudah membaca dan menyetujui ${FAKE_CONTENT.title} versi 1`);
    expect(accept()).toBeDisabled();
    expect(screen.getByText('Centang kotak di atas untuk melanjutkan')).toBeInTheDocument();
    await user.click(checkbox());
    expect(accept()).toBeEnabled();
    await user.click(checkbox());
    expect(accept()).toBeDisabled();
    expect(consentPosts()).toEqual([]);
  });

  it('accepts: ONE bearer POST with exactly the three fields and no extra header, then the server\'s own list says it is recorded', async () => {
    const user = userEvent.setup();
    const { token } = await openHarness();
    await user.click(checkbox());
    await user.click(accept());
    expect(await screen.findByText('Pertanyaan 1 dari 5')).toBeInTheDocument();
    expect(consentPosts()).toHaveLength(1);
    const [post] = consentPosts();
    expect(post.headers.authorization).toBe(`Bearer ${token}`);
    expect(post.headers['idempotency-key']).toBeUndefined();
    expect(hits('GET', '/api/v1/me/consents').length).toBeGreaterThanOrEqual(2); // the read-back and the refresh
    expect(requests.filter((request) => request.method === 'POST' && request.path !== '/api/v1/me/consents')).toEqual([]);
  });

  it('a double click sends ONE request', async () => {
    const user = userEvent.setup();
    const started = Promise.withResolvers();
    const gate = Promise.withResolvers();
    server.use(http.post(consentsPath, async () => {
      started.resolve();
      await gate.promise;
      return HttpResponse.json({ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 1, version: 1, publishedAt: '2026-12-01T00:00:00Z', allowedActions: ['ACCEPT', 'DECLINE'], status: 'ACCEPTED', permitted: true, lastDecision: { consentEventId: 9, action: 'ACCEPT', version: 1, decidedAt: '2026-12-18T03:00:00Z' } }, { status: 201 });
    }));
    await openHarness();
    await user.click(checkbox());
    await user.click(accept());
    await started.promise;
    expect(screen.getByRole('button', { name: /Mencatat/ })).toHaveAttribute('aria-busy', 'true');
    await user.click(screen.getByRole('button', { name: /Mencatat/ }));
    await user.keyboard('{Enter}');
    expect(consentPosts()).toHaveLength(1);
    gate.resolve();
    await waitFor(() => expect(consentPosts()).toHaveLength(1));
  });

  it('a version that changed while the customer read: 409 reloads the newest policy, and the box is a NEW one for the new version', async () => {
    const user = userEvent.setup();
    await openHarness();
    await user.click(checkbox());
    publishPolicyVersion('TERMS_ACCEPTANCE');
    await user.click(accept());
    expect(await screen.findByText(/Ketentuan diperbarui saat Anda membaca\. Versi terbaru sudah dimuat/)).toBeInTheDocument();
    expect(await screen.findByText(/versi 2$/)).toBeInTheDocument();
    expect(checkbox()).not.toBeChecked();
    expect(accept()).toBeDisabled();
    expect(consentPosts()).toHaveLength(1);
    await user.click(checkbox());
    await user.click(accept());
    expect(await screen.findByText('Pertanyaan 1 dari 5')).toBeInTheDocument();
    expect(consentPosts()).toHaveLength(2);
  });

  it('an answer that never arrives, when the server DID record it: not a failure; the read-back proves it; still one POST', async () => {
    const user = userEvent.setup();
    const customer = await openHarness();
    server.use(http.post(consentsPath, () => {
      recordConsentFor(customer.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
      return HttpResponse.error();
    }));
    await user.click(checkbox());
    await user.click(accept());
    expect(await screen.findByText(/Jawaban server tidak sampai, tetapi pembacaan ulang daftar ketentuan memastikannya/)).toBeInTheDocument();
    expect(await screen.findByText('Pertanyaan 1 dari 5')).toBeInTheDocument();
    expect(consentPosts()).toHaveLength(1);
  });

  it('an answer that never arrives, when nothing was recorded: "Belum pasti" with "Periksa lagi" (a READ), never "gagal", never a second POST', async () => {
    const user = userEvent.setup();
    const customer = await openHarness();
    server.use(http.post(consentsPath, () => HttpResponse.error()));
    await user.click(checkbox());
    await user.click(accept());
    expect(await screen.findByText(/Belum dapat dipastikan apakah persetujuan Anda tercatat/)).toBeInTheDocument();
    expect(screen.getByText(/Belum pasti:/)).toBeInTheDocument();
    expect(consentPosts()).toHaveLength(1);

    const readsBefore = hits('GET', '/api/v1/me/consents').length;
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await screen.findByText(/Daftar ketentuan belum menunjukkan persetujuan Anda/)).toBeInTheDocument();
    expect(hits('GET', '/api/v1/me/consents').length).toBeGreaterThan(readsBefore);
    expect(consentPosts()).toHaveLength(1); // checking sends nothing

    recordConsentFor(customer.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' }); // it WAS recorded after all
    await user.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    expect(await screen.findByText('Pertanyaan 1 dari 5')).toBeInTheDocument();
    expect(consentPosts()).toHaveLength(1);
  });

  it('read-after-write mismatch: the POST says recorded but the server\'s list does not show it: never shown as done', async () => {
    const user = userEvent.setup();
    await openHarness();
    server.use(
      http.post(consentsPath, () => HttpResponse.json({ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 1, version: 1, publishedAt: '2026-12-01T00:00:00Z', allowedActions: ['ACCEPT', 'DECLINE'], status: 'ACCEPTED', permitted: true, lastDecision: { consentEventId: 9, action: 'ACCEPT', version: 1, decidedAt: '2026-12-18T03:00:00Z' } }, { status: 201 })),
      http.get(consentsPath, () => HttpResponse.json({ data: [{ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 1, version: 1, publishedAt: '2026-12-01T00:00:00Z', allowedActions: ['ACCEPT', 'DECLINE'], status: 'NO_DECISION', permitted: false, lastDecision: null }] })),
    );
    await user.click(checkbox());
    await user.click(accept());
    expect(await screen.findByText(/Server tidak menunjukkan persetujuan pada versi yang Anda baca/)).toBeInTheDocument();
    expect(screen.queryByText('Pertanyaan 1 dari 5')).not.toBeInTheDocument();
  });

  it('the policy disappeared (404): says so and reloads the list', async () => {
    const user = userEvent.setup();
    await openHarness();
    server.use(http.post(consentsPath, () => HttpResponse.json({ error: { code: 'POLICY_NOT_FOUND', message: 'raw', details: [], requestId: 'r' } }, { status: 404 })));
    await user.click(checkbox());
    await user.click(accept());
    expect(await screen.findByText(/Ketentuan ini tidak ditemukan lagi di server/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('raw');
  });

  it('logout while the POST is on the wire: the late answer is discarded: nothing is drawn for the new context, and no read-back is made for it', async () => {
    const user = userEvent.setup();
    const started = Promise.withResolvers();
    const gate = Promise.withResolvers();
    server.use(http.post(consentsPath, async () => {
      started.resolve();
      await gate.promise;
      return HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'late', details: [], requestId: 'r' } }, { status: 500 });
    }));
    await openHarness();
    await user.click(checkbox());
    await user.click(accept());
    await started.promise;
    const readsBefore = hits('GET', '/api/v1/me/consents').length;
    act(() => { useAuthStore.getState().markAnonymous(); });
    gate.resolve();
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect(screen.queryByText(/Persetujuan Anda tercatat|Belum dapat dipastikan|Layanan sedang tidak tersedia/)).not.toBeInTheDocument();
    expect(hits('GET', '/api/v1/me/consents').length).toBe(readsBefore);
    expect(consentPosts()).toHaveLength(1);
  });

  it('the session ended before the click: nothing is sent', async () => {
    const user = userEvent.setup();
    await openHarness();
    await user.click(checkbox());
    act(() => { useAuthStore.getState().markAnonymous(); });
    expect(screen.queryByRole('button', { name: 'Setujui dan lanjutkan' })).not.toBeInTheDocument();
    expect(consentPosts()).toEqual([]);
  });

  it('the demo customer (who has an account) is never offered this step', async () => {
    resetAuthStoreForTests();
    signIn(CUSTOMER);
    render(<Harness />);
    await screen.findByText(/Akun simulasi Anda sudah ada/, {}, FIRST_RENDER_WAIT);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(consentPosts()).toEqual([]);
  });

  it('a "terms" the server will not let this customer accept (no ACCEPT action) cannot be submitted', async () => {
    server.use(http.get(consentsPath, () => HttpResponse.json({ data: [{ purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', policyId: 1, version: 1, publishedAt: '2026-12-01T00:00:00Z', allowedActions: ['DECLINE'], status: 'NO_DECISION', permitted: false, lastDecision: null }] })));
    const user = userEvent.setup();
    await openHarness();
    await user.click(checkbox());
    expect(accept()).toBeDisabled();
    expect(screen.getByText('Server tidak mengizinkan persetujuan untuk ketentuan ini')).toBeInTheDocument();
    expect(consentPosts()).toEqual([]);
  });
});
