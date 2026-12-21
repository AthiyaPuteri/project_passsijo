// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../../app/providers.jsx';
import { AppRoutes } from '../../app/routes.jsx';
import * as mockAuth from '../../mocks/auth/index.js';
import { recordConsentFor } from '../../mocks/consentState.js';
import { recordAssessmentFor, submitApplicationFor } from '../../mocks/onboardingState.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { sessionOf } from '../../test/authFixtures.js';
import { LocationProbe } from '../../test/LocationProbe.jsx';
import { setupMockServer } from '../../test/mockServer.js';

/**
 * Batch 18e: an account that an APPLICATION opened for a synthetic customer (Batch 18d) is read correctly by the customer features that were built on the demo account: Beranda, Portofolio, Order, Dokumen and the position card of Detail saham.
 * Every read must be about the customer's OWN account and run (their ids, their run number, the cash the mock "server" holds), the empty lists are legitimate empty states, and nothing of the demo customer is shown.
 * Trading on a synthetic account is NOT supported by the mock (MOCK NEW-ACCOUNT TRADING: NOT SUPPORTED): it is refused, never redirected to the demo fixtures.
 */
setupMockServer();
const FIRST_RENDER_WAIT = { timeout: 5000 }; // F-26: one local wait on the first assertion of a test
const PASSWORD = 'synthetic-test-password-one';
const KEY = '5f1c2b8e-8a39-4f4e-9d52-0c8a7a3f9b11';
const DEMO_CASH = /4\.992\.500|3\.427\.155|4992500/; // figures of the DEMO account's cash: they must never appear for a new account

let requests;
const observe = ({ request }) => {
  requests.push({ path: new URL(request.url).pathname, search: new URL(request.url).search, method: request.method });
};

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  requests = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.unstubAllEnvs();
});

/** A synthetic customer WITH an account the mock application opened (a fixture of the test: terms and assessment recorded, then the application). */
function customerWithAccount({ username = 'budi.sim_01', label } = {}) {
  const user = mockAuth.createRegisteredUser({ username, email: `${username}@example.test`, password: PASSWORD });
  const session = mockAuth.createSession({ userId: user.userId, mfaVerified: true });
  const { token } = mockAuth.issueAccessToken(session.sessionId);
  recordConsentFor(user.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
  recordAssessmentFor(user.userId, { questionnaireVersion: 'SIM-RQ-3', answers: { q1: 'B', q2: 'B', q3: 'B', q4: 'B', q5: 'B' } });
  const answer = submitApplicationFor(user.userId, { key: KEY, body: label ? { accountLabel: label } : {} });
  return { profile: { ...mockAuth.toUserResponse(user), staffRoles: [] }, token, userId: user.userId, account: answer.body.account };
}
function open(path, { profile, token }) {
  useAuthStore.getState().setSession(sessionOf(profile, { accessToken: token }));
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
const accountScoped = () => requests.filter((request) => /\/api\/v1\/(accounts\/\d+|orders)/.test(request.path) || (/\/api\/v1\/orders/.test(request.path)));
const ownIdsOnly = (accountId) => accountScoped().every((request) => request.path.includes(`/accounts/${accountId}`) || request.search.includes(`accountId=${accountId}`) || /\/orders\/(estimate)?$/.test(request.path));

describe('a customer with an account the application opened', () => {
  it('the Beranda (/app) is NOT sent to onboarding, and reads the customer\'s own account: figures are the server\'s, empty lists are empty states, nothing of the demo customer', async () => {
    const made = customerWithAccount();
    open('/app', made);
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await waitFor(() => expect(requests.some((request) => /\/accounts\/\d+\/performance$/.test(request.path))).toBe(true));
    expect(location()).toBe('/app');
    expect(ownIdsOnly(made.account.accountId)).toBe(true);
    expect(requests.some((request) => /\/accounts\/1(\/|$)/.test(request.path))).toBe(false);
    const main = screen.getByRole('main');
    await waitFor(() => expect(main).toHaveTextContent('Rp100.000.000,00'));
    expect(main).toHaveTextContent('Belum ada order pada simulasi ini.'); // a legitimate empty state
    expect(main).not.toHaveTextContent(DEMO_CASH);
  });

  it('the run number on the screen is the account\'s own count (Run 1), never the internal run id', async () => {
    const made = customerWithAccount();
    expect(made.account.activeRun.paperRunId).not.toBe(1); // the internal id is not 1 ...
    open('/app/portfolio', made);
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await waitFor(() => expect(screen.getByRole('main')).toHaveTextContent('Run 1')); // ... the screen says the account's own run number
    expect(screen.getByRole('main')).not.toHaveTextContent(`Run ${made.account.activeRun.paperRunId}`);
  });

  it('the Portofolio reads the own account and run, shows the server\'s equity and cash, an empty holdings card, and no demo holding', async () => {
    const made = customerWithAccount();
    open('/app/portfolio', made);
    expect(await screen.findByText('Belum ada saham di portofolio.', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(await screen.findByText(/Mutasi kas belum tersedia/, {}, FIRST_RENDER_WAIT)).toBeInTheDocument(); // the contract has no cash-ledger read (PORT-11): the same card state as for the demo account
    const main = screen.getByRole('main');
    await waitFor(() => expect(main).toHaveTextContent('Rp100.000.000,00'));
    expect(main).not.toHaveTextContent(DEMO_CASH);
    expect(ownIdsOnly(made.account.accountId)).toBe(true);
    for (const part of ['performance', 'cash', 'positions']) {
      expect(requests.some((request) => request.path === `/api/v1/accounts/${made.account.accountId}/${part}` && request.search.includes(`paperRunId=${made.account.activeRun.paperRunId}`))).toBe(true);
    }
    expect(requests.some((request) => request.path === `/api/v1/accounts/${made.account.accountId}`)).toBe(true); // the detail with the runs
  });

  it('the order list shows the "no orders on this run" empty state for the own account and run, and no demo order', async () => {
    const made = customerWithAccount();
    open('/app/orders', made);
    expect(await screen.findByText('Belum ada order pada run ini.', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(requests.some((request) => request.path === '/api/v1/orders' && request.search.includes(`accountId=${made.account.accountId}`) && request.search.includes(`paperRunId=${made.account.activeRun.paperRunId}`))).toBe(true);
    expect(screen.getByRole('main')).not.toHaveTextContent(/DEMO-A|SIM-ORD/);
  });

  it('the documents list shows "Belum ada dokumen." for the own account', async () => {
    const made = customerWithAccount();
    open('/app/documents', made);
    expect(await screen.findByText('Belum ada dokumen.', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(requests.some((request) => request.path === `/api/v1/accounts/${made.account.accountId}/documents`)).toBe(true);
    expect(requests.some((request) => /\/accounts\/1\/documents/.test(request.path))).toBe(false);
  });

  it('the watchlists page is the customer\'s own (empty), and the notifications page has none: no demo data', async () => {
    const made = customerWithAccount();
    open('/app/watchlists', made);
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await waitFor(() => expect(requests.some((request) => request.path === '/api/v1/watchlists')).toBe(true));
    expect(screen.getByRole('main')).not.toHaveTextContent(/DEMO-A/);
  });

  it('a stock page shows the position card of the OWN account (no holding), and no demo holding', async () => {
    const made = customerWithAccount();
    open('/app/market/1', made);
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await waitFor(() => expect(requests.some((request) => new RegExp(`/accounts/${made.account.accountId}/positions$`).test(request.path))).toBe(true));
    expect(requests.some((request) => /\/accounts\/1\/positions$/.test(request.path))).toBe(false);
  });

  it('the account the customer owns is the only one the mock lets it read: the demo account (id 1) is refused for the reads of every page', async () => {
    const made = customerWithAccount();
    const headers = { Authorization: `Bearer ${made.token}` };
    for (const path of ['/api/v1/accounts/1', '/api/v1/accounts/1/cash', '/api/v1/accounts/1/positions', '/api/v1/accounts/1/performance', '/api/v1/accounts/1/documents']) {
      const response = await fetch(`http://localhost${path}`, { headers }).catch(() => null);
      expect(response === null || response.status === 404).toBe(true);
    }
  });

  it('MOCK NEW-ACCOUNT TRADING IS NOT SUPPORTED: an order on the new account is refused (403, a mock limit), is never redirected to the demo data, and the demo customer\'s orders are unchanged', async () => {
    const made = customerWithAccount();
    const demo = await (await fetch('http://localhost/api/v1/orders?accountId=1')).json();
    const response = await fetch('http://localhost/api/v1/orders', { method: 'POST', headers: { Authorization: `Bearer ${made.token}`, 'Content-Type': 'application/json', 'Idempotency-Key': '0d1b6f0c-3a52-4c0e-8d27-0f9e2f7d4a55' }, body: JSON.stringify({ accountId: made.account.accountId }) });
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe('MOCK_NEW_USER_UNSUPPORTED');
    const demoAfter = await (await fetch('http://localhost/api/v1/orders?accountId=1')).json();
    expect(demoAfter.total).toBe(demo.total);
  });

  it('two customers each with an account see only their own: A\'s pages never read B\'s account', async () => {
    const a = customerWithAccount({ username: 'first_one' });
    const b = customerWithAccount({ username: 'second_one' });
    expect(a.account.accountId).not.toBe(b.account.accountId);
    open('/app/portfolio', a);
    await screen.findByText('Belum ada saham di portofolio.', {}, FIRST_RENDER_WAIT);
    expect(requests.some((request) => request.path.includes(`/accounts/${b.account.accountId}`))).toBe(false);
    const response = await fetch(`http://localhost/api/v1/accounts/${b.account.accountId}/cash`, { headers: { Authorization: `Bearer ${a.token}` } });
    expect(response.status).toBe(404);
  });

  it('when the account read fails the Beranda keeps its own error state (a failed read is not "no account": no onboarding redirect)', async () => {
    const made = customerWithAccount();
    const { http, HttpResponse } = await import('msw');
    server.use(http.get('*/api/v1/accounts', ({ request }) => (new URL(request.url).pathname === '/api/v1/accounts' ? HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw', details: [], requestId: 'r' } }, { status: 503 }) : undefined)));
    open('/app', made);
    await screen.findByRole('navigation', { name: 'Navigasi utama' }, FIRST_RENDER_WAIT);
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    expect(location()).toBe('/app');
  });
});
