// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { resetScenario } from '../../mocks/scenarios.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';

/**
 * Batch 12b, context safety of the Portofolio (P1): which account and which run it reads for, and that an answer for another one is never shown. Two accounts and several runs are made with the
 * mock API (MSW); the context is changed with the real actions of the workspace store (there is no account selector yet). jsdom evidence, not a browser, and not the real backend.
 *   E1 account switch  E2 run switch  E3 logout while pending  E4 login again  E5 A->B->A  E6 no account or run  E7 mixed resources  E8 a mismatched answer  E9 the workspace sync fix
 */
setupMockServer();

const NOW = '2026-12-10T07:06:00Z';
const ACCOUNTS = [
  { accountId: 1, label: 'Akun A', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: { paperRunId: 2, runNumber: 2, startedAt: '2026-12-01T02:00:00Z' } },
  { accountId: 2, label: 'Akun B', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: { paperRunId: 5, runNumber: 1, startedAt: '2026-12-05T02:00:00Z' } },
];
const RUNS_OF_A = [
  { paperRunId: 2, runNumber: 2, status: 'ACTIVE', startedAt: '2026-12-01T02:00:00Z' },
  { paperRunId: 3, runNumber: 3, status: 'ARCHIVED', startedAt: '2026-11-01T02:00:00Z' },
];
/** The equity of an account and run: a number only that pair can give (cash = account * 1000 + run). */
const cashOf = (account, run) => account * 1000 + run;
const money = (n) => `${n}.00`;
const rupiah = (n) => `Rp${n.toLocaleString('id-ID')},00`;

let requests;
let slow; // "account/run" pairs whose answers come late
let wrongRun; // "account/run" pairs whose cash answers about another run
let failing; // paths that fail

const pairOf = (url) => {
  const match = /\/accounts\/(\d+)\//.exec(url.pathname);
  return match ? `${match[1]}/${Number(url.searchParams.get('paperRunId'))}` : null;
};
const late = async (request) => { if (slow.has(pairOf(new URL(request.url)))) await delay(300); };

function installMock() {
  server.use(
    http.get('*/api/v1/accounts', () => HttpResponse.json({ data: ACCOUNTS })),
    http.get('*/api/v1/accounts/:accountId', ({ params }) => HttpResponse.json({ ...ACCOUNTS.find((a) => a.accountId === Number(params.accountId)), runs: Number(params.accountId) === 1 ? [...RUNS_OF_A].reverse() : [{ paperRunId: 5, runNumber: 1, status: 'ACTIVE', startedAt: '2026-12-05T02:00:00Z', endedAt: null }] })),
    http.get('*/api/v1/accounts/:accountId/performance', async ({ request, params }) => {
      await late(request);
      if (failing.has('performance')) return HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw server text', details: [], requestId: 'r-1' } }, { status: 503 });
      const account = Number(params.accountId);
      const run = Number(new URL(request.url).searchParams.get('paperRunId'));
      const cash = cashOf(account, run);
      return HttpResponse.json({
        accountId: account, paperRunId: run, currency: 'IDR', asOf: NOW, method: 'VAL-1.0', valuationComplete: true, valuationStale: false, missingPriceInstrumentIds: [],
        settledCash: money(cash), unsettledSellReceivables: '0.00', unsettledBuyPayables: '0.00', marketValue: '0.00', totalEquity: money(cash), netContributions: money(1000),
        netProfitLoss: money(cash - 1000), realizedProfitLoss: '0.00', unrealizedProfitLoss: '0.00', carryingCost: '0.00', returnPercent: null, holdings: [],
      });
    }),
    http.get('*/api/v1/accounts/:accountId/cash', async ({ request, params }) => {
      await late(request);
      if (failing.has('cash')) return HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw server text', details: [], requestId: 'r-2' } }, { status: 503 });
      const account = Number(params.accountId);
      const run = Number(new URL(request.url).searchParams.get('paperRunId'));
      const answered = wrongRun.has(`${account}/${run}`) ? run + 100 : run;
      const cash = cashOf(account, run);
      return HttpResponse.json({ accountId: account, paperRunId: answered, runStatus: 'ACTIVE', currency: 'IDR', settledCash: money(cash), reservedForBuyOrders: '0.00', unsettledBuyPayables: '0.00', unsettledSellReceivables: '0.00', pendingWithdrawals: '0.00', buyingPower: money(cash + 10), withdrawableCash: money(cash + 20), asOf: NOW });
    }),
    http.get('*/api/v1/accounts/:accountId/positions', async ({ request, params }) => {
      await late(request);
      if (failing.has('positions')) return HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw server text', details: [], requestId: 'r-3' } }, { status: 503 });
      const run = Number(new URL(request.url).searchParams.get('paperRunId'));
      return HttpResponse.json({ accountId: Number(params.accountId), paperRunId: run, data: [{ positionId: Number(params.accountId) * 10 + run, instrumentId: 1, symbol: `P${params.accountId}R${run}`, name: 'x', totalQuantity: 100, settledQuantity: 100, sellableQuantity: 100, averageCost: '1.00' }] });
    }),
  );
}

const observe = ({ request }) => {
  const url = new URL(request.url);
  requests.push({ method: request.method, path: url.pathname.replace('/api/v1', ''), key: pairOf(url) });
};
const scoped = () => requests.filter((r) => r.key !== null);

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetScenario();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  requests = [];
  slow = new Set();
  wrongRun = new Set();
  failing = new Set();
  server.events.on('request:start', observe);
  installMock();
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetScenario();
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.unstubAllEnvs();
});

const card = (name) => screen.getByRole('region', { name });
const ws = () => useWorkspaceStore.getState();
const shown = (name, text) => waitFor(() => expect(within(card(name)).queryAllByText(text).length).toBeGreaterThan(0));
const sleep = (ms) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const holding = (symbol) => waitFor(() => expect(within(card('Posisi saham')).getByRole('rowheader')).toHaveTextContent(symbol));
const text = () => screen.getByRole('main').textContent;

describe('E1: the account changes while the first account\'s answers are on the wire', () => {
  it('the late answers of account A are never shown in account B, and the new reads ask for account B and its run', async () => {
    slow.add('1/2');
    renderApp('/app/portfolio', { user: CUSTOMER });
    await screen.findByText('Akun A');
    await waitFor(() => expect(requests.some((r) => r.key === '1/2')).toBe(true));
    act(() => { ws().selectAccount(2); });

    await shown('Total ekuitas', rupiah(cashOf(2, 5)));
    expect(screen.getByText('Akun B')).toBeInTheDocument();
    expect(text()).not.toContain(rupiah(cashOf(1, 2)));
    await sleep(450);
    expect(text()).not.toContain(rupiah(cashOf(1, 2)));
    await holding('P2R5');
    expect(card('Posisi saham').textContent).not.toMatch(/P1R2/);
    expect(scoped().filter((r) => r.key === '2/5').map((r) => r.path).sort()).toEqual(['/accounts/2/cash', '/accounts/2/cash/activity', '/accounts/2/performance', '/accounts/2/positions']);
    expect(scoped().filter((r) => /^2\//.test(r.key) && r.key !== '2/5')).toEqual([]); // never account B with another run
  });
});

describe('E2: the run changes', () => {
  it('no stale holdings or totals: every card belongs to the new run, and the run card names it as archived', async () => {
    slow.add('1/2');
    renderApp('/app/portfolio', { user: CUSTOMER });
    await screen.findByText('Akun A');
    await waitFor(() => expect(requests.some((r) => r.key === '1/2')).toBe(true));
    act(() => { ws().setRuns(1, RUNS_OF_A); ws().selectRun(3); });
    await shown('Total ekuitas', rupiah(cashOf(1, 3)));
    expect(within(card('Run simulasi')).getByText('Run 3, diarsipkan, dimulai 1 Nov 2026')).toBeInTheDocument();
    await sleep(450);
    expect(text()).not.toContain(rupiah(cashOf(1, 2)));
    await holding('P1R3');
    expect(card('Posisi saham').textContent).not.toMatch(/P1R2/);
    expect(scoped().filter((r) => r.key === '1/3').map((r) => r.path).sort()).toEqual(['/accounts/1/cash', '/accounts/1/cash/activity', '/accounts/1/performance', '/accounts/1/positions']);
  });
});

describe('E3: logout while the Portofolio is reading', () => {
  it('nothing of the old session is shown afterwards, and no private request is sent after the session ended', async () => {
    slow.add('1/2');
    renderApp('/app/portfolio', { user: CUSTOMER });
    await screen.findByText('Akun A');
    await waitFor(() => expect(requests.some((r) => r.key === '1/2')).toBe(true));
    act(() => useAuthStore.getState().clearSession());
    await waitFor(() => expect(currentLocation()).toMatch(/^\/login/));
    const before = scoped().length;
    await sleep(500); // the answers come now
    expect(document.body.textContent).not.toMatch(/Akun A|P1R2|Rp1\.002|Total ekuitas/);
    expect(scoped().length).toBe(before);
    expect(ws().accountId).toBeNull();
  });
});

describe('E4: a new session starts clean', () => {
  it('the choice of account B and its figures belonged to the old session; the new one starts from its own accounts', async () => {
    renderApp('/app/portfolio', { user: CUSTOMER });
    await shown('Total ekuitas', rupiah(cashOf(1, 2)));
    act(() => { ws().selectAccount(2); });
    await shown('Total ekuitas', rupiah(cashOf(2, 5)));
    act(() => {
      useAuthStore.getState().clearSession();
      useAuthStore.getState().setSession(sessionOf({ ...CUSTOMER, userId: 9, username: 'pelanggan_baru', email: 'baru@example.test' }, { accessToken: 'token-baru' }));
    });
    await waitFor(() => expect(ws().accountId).toBe(1));
    await shown('Total ekuitas', rupiah(cashOf(1, 2)));
    expect(text()).not.toContain(rupiah(cashOf(2, 5)));
  });
});

describe('E5: A -> B -> A, with the first A answering last', () => {
  it('the delayed answer of the first A request never overwrites the newer A', async () => {
    slow.add('1/2');
    renderApp('/app/portfolio', { user: CUSTOMER });
    await screen.findByText('Akun A');
    await waitFor(() => expect(requests.filter((r) => r.key === '1/2').length).toBeGreaterThanOrEqual(3));
    act(() => { ws().selectAccount(2); });
    await shown('Total ekuitas', rupiah(cashOf(2, 5)));
    slow.delete('1/2');
    act(() => { ws().selectAccount(1); });
    await shown('Total ekuitas', rupiah(cashOf(1, 2)));
    await sleep(450); // the first A answers (late) now, then nothing may change
    expect(within(card('Total ekuitas')).queryAllByText(rupiah(cashOf(1, 2))).length).toBeGreaterThan(0);
    expect(text()).not.toContain(rupiah(cashOf(2, 5)));
    await holding('P1R2');
    expect(card('Posisi saham').textContent).not.toMatch(/P2R5/);
  });
});

describe('E6: no account, or an account without a run', () => {
  it('no account: the page says so, and no private request is sent', async () => {
    server.use(http.get('*/api/v1/accounts', () => HttpResponse.json({ data: [] })));
    renderApp('/app/portfolio', { user: CUSTOMER });
    expect(await screen.findByText('Belum ada akun simulasi')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Portofolio' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(scoped()).toEqual([]);
  });

  it('an account without a run: the page says there is no run, and nothing keeps loading', async () => {
    server.use(http.get('*/api/v1/accounts', () => HttpResponse.json({ data: [{ ...ACCOUNTS[0], activeRun: null }] })));
    renderApp('/app/portfolio', { user: CUSTOMER });
    expect(await screen.findByText('Belum ada run simulasi aktif')).toBeInTheDocument();
    expect(screen.queryByText(/Memuat/)).not.toBeInTheDocument();
    expect(scoped()).toEqual([]);
  });

  it('the accounts read fails: the page says so with ONE retry, not an eternal loading state; the retry reads the accounts again', async () => {
    let failingAccounts = true;
    server.use(http.get('*/api/v1/accounts', () => (failingAccounts ? HttpResponse.json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'raw', details: [], requestId: 'r' } }, { status: 503 }) : HttpResponse.json({ data: ACCOUNTS }))));
    renderApp('/app/portfolio', { user: CUSTOMER });
    const retry = await screen.findByRole('button', { name: 'Coba lagi' });
    expect(screen.queryByText('Memuat portofolio…')).not.toBeInTheDocument();
    failingAccounts = false;
    act(() => retry.click());
    await shown('Total ekuitas', rupiah(cashOf(1, 2)));
  });
});

describe('E7: separate reads are never combined across contexts', () => {
  it('when the run changes, a read that is still on the wire for the old run cannot lend its figure to the new run\'s card', async () => {
    slow.add('1/2'); // all three reads of 1/2 are late; 1/3 is quick
    renderApp('/app/portfolio', { user: CUSTOMER });
    await screen.findByText('Akun A');
    await waitFor(() => expect(requests.filter((r) => r.key === '1/2').length).toBeGreaterThanOrEqual(3));
    act(() => { ws().setRuns(1, RUNS_OF_A); ws().selectRun(3); });
    await shown('Total ekuitas', rupiah(cashOf(1, 3)));
    await sleep(450);
    const equity = card('Total ekuitas').textContent;
    expect(equity).toContain(rupiah(cashOf(1, 3)));
    expect(equity).not.toContain(rupiah(cashOf(1, 2)));
    expect(equity).not.toContain(rupiah(cashOf(1, 2) + 10)); // the buying power of the old run
    expect(equity).not.toContain(rupiah(cashOf(1, 2) + 20)); // its withdrawable cash
  });
});

describe('E8: an answer that says it is about another run is not shown', () => {
  it('the cash card refuses it (its own failure and retry; the other cards are unaffected, and nothing of the wrong answer is shown)', async () => {
    wrongRun.add('1/2');
    renderApp('/app/portfolio', { user: CUSTOMER });
    await shown('Total ekuitas', rupiah(cashOf(1, 2))); // from the performance read
    expect(within(card('Total ekuitas')).getByText('Rincian kas belum dapat dimuat')).toBeInTheDocument();
    expect(within(card('Total ekuitas')).getByText('Kas settle').nextSibling).toHaveTextContent('Belum tersedia');
    expect(text()).not.toContain(rupiah(cashOf(1, 2) + 10));
    await holding('P1R2');
  });
});

describe('E9: the workspace synchronization fix still holds', () => {
  it('an accounts answer that arrives after sign-out does not put the old account back into the signed-out workspace', async () => {
    server.use(http.get('*/api/v1/accounts', async () => { await delay(200); return HttpResponse.json({ data: ACCOUNTS }); }));
    renderApp('/app/portfolio', { user: CUSTOMER });
    await waitFor(() => expect(requests.some((r) => r.path === '/accounts')).toBe(true));
    act(() => useAuthStore.getState().clearSession());
    await waitFor(() => expect(currentLocation()).toMatch(/^\/login/));
    await sleep(350);
    expect(ws().accountId).toBeNull();
    expect(ws().accounts).toEqual([]);
  });
});

describe('Batch 12c: navigation while reading, and a reload across a context change', () => {
  it('E10: leaving the page while the reads are on the wire: no state is written after the page is gone (no console error), the late answers show nowhere, and no portfolio request is made again', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    slow.add('1/2');
    renderApp('/app/portfolio', { user: CUSTOMER });
    await screen.findByText('Akun A');
    await waitFor(() => expect(requests.filter((r) => r.key === '1/2').length).toBeGreaterThanOrEqual(3));
    act(() => { screen.getByRole('link', { name: 'Order' }).click(); });
    await screen.findByRole('heading', { level: 1, name: 'Order' });
    const before = scoped().length;
    await sleep(500); // the answers of the page that is gone arrive now
    expect(document.body.textContent).not.toMatch(/Rp1\.002|P1R2|Total ekuitas/);
    expect(scoped().length).toBe(before);
    expect(errors.mock.calls.filter(([message]) => /unmounted|state update|act\(/i.test(String(message)))).toEqual([]);
    errors.mockRestore();
  });

  it('E11: the reload belongs to the context it was shown in: in this mock the positions list a holding that the performance does not value, so each account shows the disagreement; after the switch the reload asks for the NEW account only', async () => {
    renderApp('/app/portfolio', { user: CUSTOMER });
    await shown('Total ekuitas', rupiah(cashOf(1, 2)));
    await within(card('Posisi saham')).findByText(/dibaca pada waktu berbeda/);
    act(() => { ws().selectAccount(2); });
    await shown('Total ekuitas', rupiah(cashOf(2, 5)));
    await holding('P2R5');
    expect(text()).not.toContain('P1R2');
    const mark = requests.length;
    await act(async () => { within(card('Posisi saham')).getByRole('button', { name: 'Muat ulang' }).click(); });
    await sleep(150);
    const asked = requests.slice(mark).filter((r) => r.key !== null);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((r) => r.key === '2/5')).toBe(true);
    expect(asked.map((r) => r.path).sort()).toEqual(['/accounts/2/performance', '/accounts/2/positions']);
  });

  it('E12: wrong ownership on ONE read (positions answer for another account) fails that card only; the others keep the right account', async () => {
    server.use(http.get('*/api/v1/accounts/:accountId/positions', ({ request }) => {
      const run = Number(new URL(request.url).searchParams.get('paperRunId'));
      return HttpResponse.json({ accountId: 99, paperRunId: run, data: [{ positionId: 1, instrumentId: 1, symbol: 'OTHER', name: 'x', totalQuantity: 1, settledQuantity: 1, sellableQuantity: 1, averageCost: '1.00' }] });
    }));
    renderApp('/app/portfolio', { user: CUSTOMER });
    await shown('Total ekuitas', rupiah(cashOf(1, 2)));
    await within(card('Posisi saham')).findByRole('button', { name: 'Coba lagi' });
    expect(text()).not.toContain('OTHER');
    expect(within(card('Run simulasi')).getByText(/Run 2/)).toBeInTheDocument();
  });
});
