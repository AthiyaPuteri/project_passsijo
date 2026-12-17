import { accountHandlers } from './accounts.js';
import { authHandlers } from './auth.js';
import { cashHandlers } from './cash.js';
import { communityHandlers } from './community.js';
import { documentHandlers } from './documents.js';
import { instrumentHandlers } from './instruments.js';
import { marketHandlers } from './market.js';
import { orderHandlers } from './orders.js';
import { performanceHandlers } from './performance.js';
import { positionHandlers } from './positions.js';
import { researchHandlers } from './research.js';
import { userHandlers } from './user.js';
import { watchlistHandlers } from './watchlists.js';

/**
 * Every mock endpoint, under /api/v1. All are GET except the sign-in steps, placing an order (POST), the customer's own community changes (PUT, DELETE, one POST) and the watchlist writes (POST, DELETE):
 *   POST /auth/login, POST /auth/login/verify   (handlers/auth.js; refresh, logout and /me from the mock state come later)
 *   /me
 *   /accounts, /accounts/{id}
 *   /instruments, /instruments/{id}, /instruments/{id}/quote, /instruments/{id}/bars
 *   /orders, /orders/{id}, /orders/estimate, POST /orders, /requests/{key}
 *   /accounts/{id}/positions, /accounts/{id}/cash, /accounts/{id}/performance
 *   /market/indices, /research, /feed   (Batch 9b: what the customer Beranda reads)
 *   /me/profile, /profiles/{handle}, /profiles/{handle}/posts, and what a customer changes there   (handlers/community.js)
 *   GET /watchlists   (Batch 10d: the Pantauan strip)
 *   POST /watchlists, POST /watchlists/{id}/items, DELETE /watchlists/{id}/items/{instrumentId}   (Batch 17b: non-trading writes, in memory; handlers/watchlists.js)
 *   GET /accounts/{id}/documents, GET /documents/{id}/download   (Batch 17b: reading only; handlers/documents.js)
 */
export const handlers = [
  ...authHandlers,
  ...userHandlers,
  ...accountHandlers,
  ...instrumentHandlers,
  ...marketHandlers,
  ...orderHandlers,
  ...positionHandlers,
  ...cashHandlers,
  ...performanceHandlers,
  ...researchHandlers,
  ...communityHandlers,
  ...watchlistHandlers,
  ...documentHandlers,
];
