import { setupServer } from 'msw/node';
import { handlers } from './handlers/index.js';

/** The mock server for tests (Node). Start it with `server.listen({ onUnhandledFrame })`, see src/test/mockServer.js. */
export const server = setupServer(...handlers);
