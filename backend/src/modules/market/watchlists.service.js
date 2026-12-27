/**
 * Watchlists: named lists of instruments a customer wants to follow.
 *
 * Rules:
 * - Ownership: a list that belongs to someone else answers exactly like a missing one
 *   (404 WATCHLIST_NOT_FOUND).
 * - Limits keep every list cheap to show: at most MAX_WATCHLISTS lists per user and
 *   MAX_ITEMS_PER_WATCHLIST instruments per list. Counting and adding happen under a lock (the
 *   user row for lists, the list row for items), so two requests at once cannot pass the limit.
 * - One list name per user (409 WATCHLIST_NAME_TAKEN); an instrument is in a list at most once.
 *   Adding it again answers 200 with the existing item; removing a missing one is a quiet 204.
 * - Each item shows the newest quote with its age and an `isStale` flag (same freshness rule as
 *   GET /instruments/{id}/quote). A watchlist price is for looking only, never for an order.
 */
import { isUniqueViolation, violatedConstraint } from '../../db/oracleErrors.js';
import { conflict, notFound } from '../../shared/errors.js';
import { toDbTimestamp } from '../../shared/time.js';
import { loadTradingStatus } from './tradingStatus.js';

export const MAX_WATCHLISTS = 10;
export const MAX_ITEMS_PER_WATCHLIST = 50;

const watchlistNotFound = () => notFound('WATCHLIST_NOT_FOUND', 'Watchlist not found.');
const nameTaken = () => conflict('WATCHLIST_NAME_TAKEN', 'You already have a watchlist with this name.');

export function createWatchlistsService({ db, repository, marketRepository, clock, marketConfig }) {
  /** Adds age, staleness and today's trading status to a quote. Without an active policy a quote counts as stale. */
  function withFreshness(quote, now, policy, statusNow) {
    if (!quote) return null;
    const ageSeconds = Math.max(0, Math.floor((now.getTime() - new Date(quote.observedAt).getTime()) / 1000));
    return { ...quote, tradingStatus: statusNow(quote.tradingStatus), ageSeconds, isStale: policy ? ageSeconds > policy.maxQuoteAgeSeconds : true };
  }

  async function requireOwnList(connection, { watchlistId, userId }) {
    if (!(await repository.lockWatchlist(connection, { watchlistId, userId }))) throw watchlistNotFound();
  }

  return {
    /** GET /watchlists: every list with its items and their newest quotes, from one snapshot. */
    async listMyWatchlists(userId) {
      const now = clock.now();
      return db.withReadOnlySnapshot(async (connection) => {
        const lists = await repository.listWatchlists(connection, userId);
        const items = await repository.listItemsWithQuotes(connection, { userId, datasetId: marketConfig.datasetId });
        const policy = await marketRepository.findActiveSimulationPolicy(connection);
        const statusNow = await loadTradingStatus(connection, { marketRepository, venueId: marketConfig.venueId, now });
        return lists.map(({ itemCount: _count, ...list }) => ({
          ...list,
          items: items
            .filter((item) => item.watchlistId === list.watchlistId)
            .map(({ watchlistId: _w, quote, ...item }) => ({ ...item, quote: withFreshness(quote, now, policy, statusNow) })),
        }));
      });
    },

    /** POST /watchlists */
    async createWatchlist({ userId, name }) {
      try {
        return await db.withTransaction(async (connection) => {
          await repository.lockUser(connection, userId);
          if ((await repository.countWatchlists(connection, userId)) >= MAX_WATCHLISTS) {
            throw conflict('WATCHLIST_LIMIT_REACHED', `You can have at most ${MAX_WATCHLISTS} watchlists.`, { limit: MAX_WATCHLISTS });
          }
          const watchlistId = await repository.insertWatchlist(connection, { userId, name });
          const list = await repository.findWatchlist(connection, { watchlistId, userId });
          return { ...list, items: [] };
        });
      } catch (error) {
        if (isUniqueViolation(error) && violatedConstraint(error) === 'UQ_BNS_WATCHLIST_USER_ID_NAME') throw nameTaken();
        throw error;
      }
    },

    /** DELETE /watchlists/{id}: removes the list and its items. */
    async deleteWatchlist({ userId, watchlistId }) {
      await db.withTransaction(async (connection) => {
        await requireOwnList(connection, { watchlistId, userId });
        await repository.deleteWatchlist(connection, watchlistId);
      });
    },

    /**
     * POST /watchlists/{id}/items
     * @returns {Promise<{ created: boolean, item: object }>} created=false when it was already in the list
     */
    async addItem({ userId, watchlistId, instrumentId }) {
      return db.withTransaction(async (connection) => {
        await requireOwnList(connection, { watchlistId, userId });
        const instrument = await marketRepository.findInstrument(connection, { instrumentId, now: toDbTimestamp(clock.now()) });
        if (!instrument) throw notFound('INSTRUMENT_NOT_FOUND', 'Instrument not found.');
        const describe = (item) => ({ ...item, symbol: instrument.symbol, name: instrument.name, status: instrument.status });

        const existing = await repository.findItem(connection, { watchlistId, instrumentId });
        if (existing) return { created: false, item: describe(existing) };

        const { count, nextSortOrder } = await repository.itemStats(connection, watchlistId);
        if (count >= MAX_ITEMS_PER_WATCHLIST) {
          throw conflict('WATCHLIST_FULL', `A watchlist can hold at most ${MAX_ITEMS_PER_WATCHLIST} instruments.`, { limit: MAX_ITEMS_PER_WATCHLIST });
        }
        await repository.insertItem(connection, { watchlistId, instrumentId, sortOrder: nextSortOrder });
        return { created: true, item: describe(await repository.findItem(connection, { watchlistId, instrumentId })) };
      });
    },

    /** DELETE /watchlists/{id}/items/{instrumentId}: removing an instrument that is not there is fine. */
    async removeItem({ userId, watchlistId, instrumentId }) {
      await db.withTransaction(async (connection) => {
        await requireOwnList(connection, { watchlistId, userId });
        await repository.deleteItem(connection, { watchlistId, instrumentId });
      });
    },
  };
}
