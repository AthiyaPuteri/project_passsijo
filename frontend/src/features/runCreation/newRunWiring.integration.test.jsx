// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { markCancelled } from '../../mocks/cancelledOrders.js';
import { resetScenario } from '../../mocks/scenarios.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests } from '../../stores/useAuthStore.js';
import { usePreferencesStore } from '../../stores/usePreferencesStore.js';
import { resetWorkspaceStoreForTests, useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';
import { resetNewRunForTests } from './useNewRun.js';

/**
 * "Mulai run baru" on the Portfolio page, through the real route, the hook, the guarded transport and the demo mock API (src/mocks/runReset.js). The demo run 2 has open orders (7, 8, 9, 10), so the server refuses until they are
 * cancelled; the tests that need a run that can be replaced cancel them in the mock first. Off (VITE_ENABLE_RUN_RESET missing): the disabled button stays and nothing is ever posted.
 */
setupMockServer();

let posts;
const observe = ({ request }) => {
  if (request.method === 'POST' && /\/runs$/.test(new URL(request.url).pathname)) posts.push(new URL(request.url).pathname.replace('/api/v1', ''));
};

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetNewRunForTests();
  resetScenario();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  posts = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetNewRunForTests();
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.unstubAllEnvs();
});

const runCard = async () => within(await screen.findByRole('region', { name: /^(Run simulasi|Simulation run)/ }));
const startButton = async (name = 'Mulai run baru') => (await runCard()).findByRole('button', { name });
const cancelOpenOrders = () => {
  for (const [orderId, version] of [[7, 5], [8, 4], [9, 3], [10, 2]]) markCancelled(orderId, { version, filledQuantity: 0, cancelRequestedAt: '2026-12-10T07:10:00Z' });
};

describe('switched off', () => {
  it('keeps the disabled button with its reason, and posts nothing', async () => {
    renderApp('/app/portfolio', { user: CUSTOMER });
    expect(await startButton()).toBeDisabled();
    expect(posts).toEqual([]);
  });
});

describe('switched on (VITE_ENABLE_RUN_RESET=true)', () => {
  beforeEach(() => vi.stubEnv('VITE_ENABLE_RUN_RESET', 'true'));

  it('a run with open orders is refused by the server: the panel says so in general words and leads to the orders', async () => {
    const user = userEvent.setup();
    renderApp('/app/portfolio', { user: CUSTOMER });
    await user.click(await startButton());
    const dialog = await screen.findByRole('dialog', { name: 'Mulai run baru?' });
    expect(posts).toEqual([]); // reading the runs and opening the confirmation send nothing
    await user.click(within(dialog).getByRole('button', { name: 'Mulai run baru' }));
    const result = await screen.findByRole('dialog', { name: 'Run baru tidak dimulai' });
    expect(posts).toEqual(['/accounts/1/runs']);
    await user.click(within(result).getByRole('button', { name: 'Lihat order terbuka' }));
    await waitFor(() => expect(currentLocation()).toBe('/app/orders'));
    expect(useWorkspaceStore.getState().runId).toBe(2);
  });

  it('a run that can be replaced: confirmed once, and closing the result moves the workspace to the new run', async () => {
    cancelOpenOrders();
    const user = userEvent.setup();
    renderApp('/app/portfolio', { user: CUSTOMER });
    await user.click(await startButton());
    const dialog = await screen.findByRole('dialog', { name: 'Mulai run baru?' });
    await user.click(within(dialog).getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts).toEqual([]);

    await user.click(await startButton());
    await user.click(within(await screen.findByRole('dialog', { name: 'Mulai run baru?' })).getByRole('button', { name: 'Mulai run baru' }));
    const result = await screen.findByRole('dialog', { name: 'Run baru dikonfirmasi server' });
    expect(useWorkspaceStore.getState().runId).toBe(2); // nothing moves while the result is on screen
    await user.click(within(result).getByRole('button', { name: 'Kembali' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(useWorkspaceStore.getState().runId).toBe(3));
    await waitFor(() => expect(useWorkspaceStore.getState().runs.map((run) => [run.paperRunId, run.runNumber, run.status])).toEqual([[1, 1, 'ARCHIVED'], [2, 2, 'ARCHIVED'], [3, 3, 'ACTIVE']]));
    expect((await runCard()).getByText(/^Run 3, sejak/)).toBeInTheDocument();
    expect(posts).toEqual(['/accounts/1/runs']);
    expect(await startButton()).toBeEnabled(); // the new run can itself be replaced later
  });

  it('speaks English when the customer chose it', async () => {
    usePreferencesStore.getState().setPreferences({ language: 'en' });
    cancelOpenOrders();
    const user = userEvent.setup();
    renderApp('/app/portfolio', { user: CUSTOMER });
    await user.click(await startButton('Start a new run'));
    await user.click(within(await screen.findByRole('dialog', { name: 'Start a new run?' })).getByRole('button', { name: 'Start a new run' }));
    expect(await screen.findByRole('dialog', { name: 'The server confirmed the new run' })).toBeInTheDocument();
  });
});
