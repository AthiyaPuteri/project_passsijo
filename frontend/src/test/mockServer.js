import { afterAll, afterEach, beforeAll } from 'vitest';
import { resetAuthMock, resetStaffGrants } from '../mocks/auth/index.js';
import { resetCommunity } from '../mocks/communityState.js';
import { resetDocumentMock } from '../mocks/documentState.js';
import { resetRequestIds } from '../mocks/http.js';
import { resetOrderSimulation } from '../mocks/orderSimulation.js';
import { resetResearchMock } from '../mocks/researchState.js';
import { resetScenario } from '../mocks/scenarios.js';
import { resetNotificationMock } from '../mocks/notificationState.js';
import { resetSettingsMock } from '../mocks/settingsState.js';
import { resetStaffConsoleMock } from '../mocks/staffConsoleState.js';
import { resetStaffOpsMock } from '../mocks/staffOpsState.js';
import { resetSupportMock } from '../mocks/supportState.js';
import { resetTradingWrites } from '../mocks/tradingWrites.js';
import { resetWatchlistMock } from '../mocks/watchlistState.js';
import { server } from '../mocks/server.js';
import { onUnhandledFrame } from '../mocks/unhandled.js';

/**
 * Use the mock API in a test file: call `setupMockServer()` once at the top level.
 *
 * - The server starts before the tests and stops after them.
 * - After every test, runtime handlers (`server.use(...)`), the scenario, the order simulation and placed orders, the community, the mock watchlists and notifications, the mock
 *   authentication (sessions, tokens, cookies, clock) and the request counter are reset, so nothing leaks into the next test.
 * - A request to /api/... that has no handler fails (and is logged) instead of reaching a real backend.
 */
export function setupMockServer() {
  beforeAll(() => server.listen({ onUnhandledFrame }));
  afterEach(() => {
    server.resetHandlers();
    resetScenario();
    resetOrderSimulation();
    resetTradingWrites();
    resetCommunity();
    resetWatchlistMock();
    resetNotificationMock();
    resetDocumentMock();
    resetSettingsMock();
    resetSupportMock();
    resetStaffOpsMock();
    resetStaffConsoleMock();
    resetResearchMock();
    resetAuthMock();
    resetStaffGrants();
    resetRequestIds();
  });
  afterAll(() => server.close());
  return server;
}
