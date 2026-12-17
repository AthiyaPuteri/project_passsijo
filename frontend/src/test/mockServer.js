import { afterAll, afterEach, beforeAll } from 'vitest';
import { resetAuthMock } from '../mocks/auth/index.js';
import { resetCommunity } from '../mocks/communityState.js';
import { resetRequestIds } from '../mocks/http.js';
import { resetOrderPlacement } from '../mocks/orderPlacement.js';
import { resetOrderSimulation } from '../mocks/orderSimulation.js';
import { resetScenario } from '../mocks/scenarios.js';
import { resetWatchlistMock } from '../mocks/watchlistState.js';
import { server } from '../mocks/server.js';
import { onUnhandledFrame } from '../mocks/unhandled.js';

/**
 * Use the mock API in a test file: call `setupMockServer()` once at the top level.
 *
 * - The server starts before the tests and stops after them.
 * - After every test, runtime handlers (`server.use(...)`), the scenario, the order simulation and placed orders, the community, the mock watchlists, the mock
 *   authentication (sessions, tokens, cookies, clock) and the request counter are reset, so nothing leaks into the next test.
 * - A request to /api/... that has no handler fails (and is logged) instead of reaching a real backend.
 */
export function setupMockServer() {
  beforeAll(() => server.listen({ onUnhandledFrame }));
  afterEach(() => {
    server.resetHandlers();
    resetScenario();
    resetOrderSimulation();
    resetOrderPlacement();
    resetCommunity();
    resetWatchlistMock();
    resetAuthMock();
    resetRequestIds();
  });
  afterAll(() => server.close());
  return server;
}
