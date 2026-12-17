// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { resetScenario } from '../../mocks/scenarios.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';
import { isReviewCurrent, reviewSnapshot } from './reviewModel.js';

/**
 * Batch 13c: the review a ticket derives, through the real route tree and the real hook (the OrderTicket is replaced by a probe that records the `ticket` it is given). The review is derived on every render from the
 * current form and data, never stored, so it cannot outlive its context. jsdom evidence; the mock API is not the real backend.
 */
let probe = null;
vi.mock('./OrderTicket.jsx', () => ({ OrderTicket: ({ ticket }) => { probe = ticket; return <div data-testid="ticket-probe" />; } }));

setupMockServer();
let requests;
const observe = ({ request }) => { const url = new URL(request.url); requests.push({ method: request.method, path: url.pathname.replace('/api/v1', ''), search: url.search }); };
const sleep = (ms) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const ACCOUNTS = [
  { accountId: 1, label: 'Akun A', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: { paperRunId: 2, startedAt: '2026-12-01T02:00:00Z' } },
  { accountId: 2, label: 'Akun B', mode: 'PAPER', currency: 'IDR', status: 'ACTIVE', activeRun: { paperRunId: 5, startedAt: '2026-12-05T02:00:00Z' } },
];
const cashOf = (accountId, runId, buyingPower) => ({ accountId, paperRunId: runId, runStatus: 'ACTIVE', currency: 'IDR', settledCash: '9999999.00', unsettledBuyPayables: '0.00', unsettledSellReceivables: '0.00', buyingPower, withdrawableCash: buyingPower, asOf: '2026-12-10T07:06:00Z' });

beforeEach(() => {
  probe = null;
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetScenario();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  requests = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetScenario();
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ready = async () => {
  renderApp('/app/market/1', { user: CUSTOMER });
  await screen.findByTestId('ticket-probe');
  await waitFor(() => expect(probe.review.funds).not.toBeNull());
  await waitFor(() => expect(probe.review.instrument).not.toBeNull());
};
const fill = () => { act(() => probe.price.onChange('5.500')); act(() => probe.lots.onChange('5')); };
const twoAccounts = () => server.use(
  http.get('*/api/v1/accounts', () => HttpResponse.json({ data: ACCOUNTS })),
  http.get('*/api/v1/accounts/:id/cash', async ({ params, request }) => {
    const run = Number(new URL(request.url).searchParams.get('paperRunId'));
    if (params.id === '1') await delay(400);
    return HttpResponse.json(cashOf(Number(params.id), run, params.id === '1' ? '1111111.00' : '2222222.00'));
  }),
  http.get('*/api/v1/accounts/:id/positions', ({ params, request }) => HttpResponse.json({ accountId: Number(params.id), paperRunId: Number(new URL(request.url).searchParams.get('paperRunId')), data: [] })),
  http.get('*/api/v1/accounts/:id/performance', ({ params }) => HttpResponse.json({ accountId: Number(params.id), asOf: '2026-12-10T07:06:00Z', valuationComplete: true, valuationStale: false, settledCash: '0.00', unsettledSellReceivables: '0.00', unsettledBuyPayables: '0.00', marketValue: '0.00', totalEquity: '0.00', netContributions: '0.00', netProfitLoss: '0.00', realizedProfitLoss: '0.00', unrealizedProfitLoss: '0.00', holdings: [] })),
);

describe('the runtime review is gated: what the customer ticket derives', () => {
  it('a complete, valid BUY is "contract-pending": priced and sized as typed, with the buying power and the last price, but NO estimate, NOT confirmable, and the ticket opens no dialog', async () => {
    await ready();
    fill();
    const { review } = probe;
    expect(review).toMatchObject({ status: 'contract-pending', side: 'BUY', price: '5500.00', lots: '5', shares: '500', confirmable: false });
    expect(review.funds).toEqual({ label: 'Daya beli', kind: 'money', value: '3427155.50' }); // the buying power, not the 4.992.500,00 settled cash
    expect(review.lastPrice).toBe('5500.00'); // a reference, apart from the limit price
    expect(review.estimates).toEqual({ value: null, fees: null, total: null });
    expect(review.blockers.map((b) => b.check).sort()).toEqual(['estimates', 'funding', 'priceLimit', 'priceRule']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter((r) => r.method !== 'GET' && !/^\/auth\//.test(r.path))).toEqual([]);
  });

  it('SELL: the sellable quantity (700, not the 1.000 owned), the funding verified, the rules and estimates still pending; an over-large amount makes it "invalid"', async () => {
    await ready();
    act(() => probe.onSideChange('SELL'));
    await waitFor(() => expect(probe.review.funds).toEqual({ label: 'Bisa dijual', kind: 'text', value: '700 lembar' }));
    fill();
    expect(probe.review.status).toBe('contract-pending');
    expect(probe.review.blockers.map((b) => b.check).sort()).toEqual(['estimates', 'priceLimit', 'priceRule']);
    act(() => probe.lots.onChange('8'));
    expect(probe.review.status).toBe('invalid');
  });

  it('an empty form is "incomplete", a malformed one "invalid"; null is never turned into zero', async () => {
    await ready();
    expect(probe.review).toMatchObject({ status: 'incomplete', price: null, lots: null, shares: null });
    act(() => probe.lots.onChange('1.5'));
    expect(probe.review.status).toBe('invalid');
    expect(probe.review.shares).toBeNull();
  });
});

describe('a review is derived, so it never outlives what it was taken from', () => {
  it('side, price and quantity changes make an earlier snapshot stale', async () => {
    await ready();
    fill();
    const snapshot = reviewSnapshot(probe.review, probe.contextKey);
    expect(isReviewCurrent(snapshot, probe.review, probe.contextKey)).toBe(true);
    act(() => probe.price.onChange('5.525'));
    expect(isReviewCurrent(snapshot, probe.review, probe.contextKey)).toBe(false);
    act(() => probe.price.onChange('5.500'));
    expect(isReviewCurrent(snapshot, probe.review, probe.contextKey)).toBe(true);
    act(() => probe.lots.onChange('6'));
    expect(isReviewCurrent(snapshot, probe.review, probe.contextKey)).toBe(false);
    act(() => probe.lots.onChange('5'));
    act(() => probe.onSideChange('SELL'));
    expect(probe.review.price).toBeNull(); // nothing of BUY is kept on SELL
    expect(isReviewCurrent(snapshot, probe.review, probe.contextKey)).toBe(false);
  });

  it('account A → B: the review is empty, its context differs, and it shows B\'s buying power only; A\'s late cash answer is never in it', async () => {
    twoAccounts();
    renderApp('/app/market/1', { user: CUSTOMER });
    await screen.findByTestId('ticket-probe');
    await waitFor(() => expect(probe.review.instrument).not.toBeNull());
    fill();
    const snapshot = reviewSnapshot(probe.review, probe.contextKey);
    const before = probe.contextKey;
    act(() => { useWorkspaceStore.getState().selectAccount(2); });
    await waitFor(() => expect(probe.contextKey).not.toBe(before));
    expect(probe.review).toMatchObject({ price: null, lots: null });
    expect(isReviewCurrent(snapshot, probe.review, probe.contextKey)).toBe(false);
    await waitFor(() => expect(probe.review.funds?.value).toBe('2222222.00'));
    await sleep(600);
    expect(probe.review.funds.value).toBe('2222222.00');
    expect(JSON.stringify(probe.review)).not.toMatch(/1111111/);
  });

  it('A → B → A restores nothing of A', async () => {
    twoAccounts();
    renderApp('/app/market/1', { user: CUSTOMER });
    await screen.findByTestId('ticket-probe');
    await waitFor(() => expect(probe.review.instrument).not.toBeNull());
    fill();
    act(() => { useWorkspaceStore.getState().selectAccount(2); });
    await waitFor(() => expect(probe.review.price).toBeNull());
    act(() => { useWorkspaceStore.getState().selectAccount(1); });
    await sleep(600);
    expect(probe.review).toMatchObject({ price: null, lots: null, shares: null });
  });

  it('a different instrument is a different page: its context and its review carry only its own identity, and start empty', async () => {
    const first = renderApp('/app/market/1', { user: CUSTOMER });
    await screen.findByTestId('ticket-probe');
    await waitFor(() => expect(probe.review.instrument?.symbol).toBe('DEMO-A'));
    fill();
    const snapshot = reviewSnapshot(probe.review, probe.contextKey);
    expect(probe.contextKey).toMatch(/:1$/);
    first.unmount();
    probe = null;
    renderApp('/app/market/2', { user: CUSTOMER });
    await screen.findByTestId('ticket-probe');
    await waitFor(() => expect(probe.review.instrument?.symbol).toBe('DEMO-B'));
    expect(probe.contextKey).toMatch(/:2$/);
    expect(probe.review).toMatchObject({ price: null, lots: null, shares: null });
    expect(isReviewCurrent(snapshot, probe.review, probe.contextKey)).toBe(false);
    expect(JSON.stringify(probe.review)).not.toMatch(/DEMO-A/);
  });

  it('logout: the page and its review go; a new sign-in starts with an empty review', async () => {
    await ready();
    fill();
    act(() => useAuthStore.getState().clearSession());
    await waitFor(() => expect(currentLocation()).toMatch(/^\/login/));
    expect(screen.queryByTestId('ticket-probe')).not.toBeInTheDocument();
    probe = null;
    resetAuthStoreForTests();
    resetWorkspaceStoreForTests();
    renderApp('/app/market/1', { user: CUSTOMER });
    await screen.findByTestId('ticket-probe');
    await waitFor(() => expect(probe.review.instrument).not.toBeNull());
    expect(probe.review).toMatchObject({ price: null, lots: null });
  });

  it('the trading status turning to halted: the review blocks ("invalid") and the snapshot is stale', async () => {
    let status = 'TRADING';
    server.use(http.get('*/api/v1/instruments/1/quote', () => HttpResponse.json({ instrumentId: 1, symbol: 'DEMO-A', observedAt: '2026-12-10T07:05:00Z', lastPrice: '5500.00', tradingStatus: status, isStale: false, ageSeconds: 1, maxQuoteAgeSeconds: 300 })));
    await ready();
    fill();
    const snapshot = reviewSnapshot(probe.review, probe.contextKey);
    expect(probe.review.status).toBe('contract-pending');
    status = 'HALTED';
    // the page reads the quote once: the same hook output is re-derived with the new status when the quote is read again (its retry or a later batch's refresh); here the pure model proves the consequence
    const { evaluateTicket } = await import('./ticketModel.js');
    const { buildReview } = await import('./reviewModel.js');
    const halted = buildReview({ instrument: { instrumentId: 1, symbol: 'DEMO-A', name: 'x', lotSize: 100 }, side: 'BUY', evaluation: evaluateTicket({ side: 'BUY', priceText: '5.500', lotsText: '5', instrument: { status: 'ACTIVE', lotSize: 100 }, quote: { tradingStatus: 'HALTED' }, fundsKnown: true, workspaceKnown: true }), funds: probe.review.funds });
    expect(halted.status).toBe('invalid');
    expect(isReviewCurrent(snapshot, halted, probe.contextKey)).toBe(false);
  });

  it('no account or run: the review is "unavailable", has no figure and no cash read was made', async () => {
    server.use(http.get('*/api/v1/accounts', () => HttpResponse.json({ data: [] })));
    renderApp('/app/market/1', { user: CUSTOMER });
    await screen.findByTestId('ticket-probe');
    await waitFor(() => expect(probe.review.instrument).not.toBeNull());
    await waitFor(() => expect(probe.review.status).toBe('unavailable'));
    expect(probe.review.funds).toBeNull();
    expect(requests.some((r) => /\/cash$/.test(r.path))).toBe(false);
  });
});
