import { instruments, quotes, watchlists as seed } from './data/index.js';
import { MOCK_NOW } from './data/anchor.js';

/**
 * The state of the mock watchlists (Batch 17b): the only mutable part of the mock dataset besides the order simulation. It follows the OpenAPI
 * (backend/docs/openapi.yaml, read only): at most 10 lists per user, names unique per user (1..80 characters), at most 50 instruments per list, adding an
 * instrument that is already there changes nothing (200), removing one that is not there is still a 204. A list belongs to the user, not to an account or run:
 * `userId` is a customer who registered (they start with no list), and null is the demo customer (the dataset's lists). Nobody reads or changes the lists of another; the ids are unique across customers.
 *
 * ASUMSI (not in the contract): the ids the mock hands out (from 100), `sortOrder` (appended), `addedAt` (the snapshot moment), and which instruments exist
 * (the mock instruments). The limits are the contract's numbers; `setWatchlistLimitsForTests` only lowers them so a test can reach "full" without 50 instruments.
 * Reset after every test (test/mockServer.js) and by `bionsMock.resetWatchlists()` in the browser.
 */
export const WATCHLIST_NAME_MAX = 80;
const CONTRACT_LIMITS = Object.freeze({ lists: 10, items: 50 });

const clone = (value) => structuredClone(value);
let limits = CONTRACT_LIMITS;
let byCustomer = new Map([[null, clone(seed)]]); // user id, or null for the demo customer -> their lists, oldest first
let nextId = 100;

function listsOf(userId) {
  if (!byCustomer.has(userId)) byCustomer.set(userId, []);
  return byCustomer.get(userId);
}

const itemOf = (instrument, sortOrder) => {
  const quote = quotes.find((entry) => entry.instrumentId === instrument.instrumentId);
  return {
    instrumentId: instrument.instrumentId,
    symbol: instrument.symbol,
    name: instrument.name,
    status: instrument.status,
    sortOrder,
    addedAt: MOCK_NOW,
    quote: quote ? { lastPrice: quote.lastPrice, observedAt: quote.observedAt, tradingStatus: quote.tradingStatus, ageSeconds: quote.ageSeconds, isStale: quote.isStale } : null,
  };
};

/** Forgets every change and every customer's lists; `empty` and `lists` say what the demo customer starts with. */
export function resetWatchlistMock({ empty = false, lists: initial } = {}) {
  limits = CONTRACT_LIMITS;
  nextId = 100;
  byCustomer = new Map([[null, initial ? clone(initial) : empty ? [] : clone(seed)]]);
}

/** Tests only: lower the limits (never above the contract's). */
export function setWatchlistLimitsForTests({ lists: maxLists = CONTRACT_LIMITS.lists, items: maxItems = CONTRACT_LIMITS.items } = {}) {
  limits = Object.freeze({ lists: Math.min(maxLists, CONTRACT_LIMITS.lists), items: Math.min(maxItems, CONTRACT_LIMITS.items) });
}

export const readWatchlists = (userId = null) => clone(listsOf(userId));

/** @returns {{ list: object } | { conflict: 'WATCHLIST_NAME_TAKEN' | 'WATCHLIST_LIMIT_REACHED' }} */
export function createWatchlist(name, userId = null) {
  const lists = listsOf(userId);
  if (lists.some((list) => list.name === name)) return { conflict: 'WATCHLIST_NAME_TAKEN' };
  if (lists.length >= limits.lists) return { conflict: 'WATCHLIST_LIMIT_REACHED' };
  const list = { watchlistId: nextId, name, createdAt: MOCK_NOW, items: [] };
  nextId += 1;
  lists.push(list);
  return { list: clone(list) };
}

/** The list and its items. @returns {boolean} false when it is not a list of this customer */
export function deleteWatchlist(watchlistId, userId = null) {
  const lists = listsOf(userId);
  const index = lists.findIndex((entry) => entry.watchlistId === watchlistId);
  if (index >= 0) lists.splice(index, 1);
  return index >= 0;
}

/** @returns {{ item: object, created: boolean } | { missing: 'WATCHLIST_NOT_FOUND' | 'INSTRUMENT_NOT_FOUND' } | { conflict: 'WATCHLIST_FULL' }} */
export function addWatchlistItem(watchlistId, instrumentId, userId = null) {
  const list = listsOf(userId).find((entry) => entry.watchlistId === watchlistId);
  if (!list) return { missing: 'WATCHLIST_NOT_FOUND' };
  const instrument = instruments.find((entry) => entry.instrumentId === instrumentId);
  if (!instrument) return { missing: 'INSTRUMENT_NOT_FOUND' };
  const there = list.items.find((entry) => entry.instrumentId === instrumentId);
  if (there) return { item: clone(there), created: false };
  if (list.items.length >= limits.items) return { conflict: 'WATCHLIST_FULL' };
  const item = itemOf(instrument, list.items.length + 1);
  list.items.push(item);
  return { item: clone(item), created: true };
}

/** @returns {{ removed: true } | { missing: 'WATCHLIST_NOT_FOUND' }} */
export function removeWatchlistItem(watchlistId, instrumentId, userId = null) {
  const list = listsOf(userId).find((entry) => entry.watchlistId === watchlistId);
  if (!list) return { missing: 'WATCHLIST_NOT_FOUND' };
  list.items = list.items.filter((entry) => entry.instrumentId !== instrumentId);
  return { removed: true };
}
