/**
 * Job: index levels.
 *
 * Once today's trading day has started, calculates each index's level for today from the daily
 * bars of its member stocks (indexLevels.rules.js) and writes it to today's BNS_INDEX_DAILY_BAR:
 * the first pass opens the bar (open, previous close), later passes move the close and widen the
 * high and low. Runs after the market feed, so it sees the newest prices.
 *
 * An index whose previous close is unknown (no level on any earlier day) is skipped: there is
 * nothing to chain from, and a level is never guessed. Days the worker did not run stay empty.
 */
import { toDbTimestamp } from '../../shared/time.js';
import { indexLevels } from './indexLevels.rules.js';
import { dayHasStarted, loadMarketDay } from './marketDay.js';

export function createIndexLevelsJob({ db, marketDataRepository, marketRepository, clock, logger, marketConfig }) {
  const { venueId, datasetId } = marketConfig;
  const skipped = new Set(); // indices already reported as "no previous close", so the log says it once

  return {
    name: 'index_levels',

    /** One pass over all indices. Returns how many index bars were written. */
    async run() {
      const now = clock.now();
      const nowText = toDbTimestamp(now);
      const day = await db.withConnection((connection) => loadMarketDay(connection, { marketRepository, venueId, now }));
      if (!day || !dayHasStarted(day, now)) return { indexBars: 0 };
      const sessionId = day.session.sessionId;
      const indices = await db.withConnection((connection) => marketDataRepository.listIndexMembers(connection, { sessionDate: day.sessionDate }));

      let indexBars = 0;
      let failed = 0;
      for (const index of indices) {
        try {
          const wrote = await db.withTransaction(async (connection) => {
            const baseLevel = await marketDataRepository.findPreviousIndexClose(connection, { indexId: index.indexId, datasetId, sessionDate: day.sessionDate });
            if (baseLevel === null) {
              if (!skipped.has(index.indexId)) logger.warn({ event: 'index_level_skipped', index: index.code, reason: 'NO_PREVIOUS_CLOSE' });
              skipped.add(index.indexId);
              return false;
            }
            const bars = await marketDataRepository.listMemberBars(connection, {
              instrumentIds: index.members.map((member) => member.instrumentId),
              datasetId,
              sessionId,
            });
            if (bars.size === 0) return false; // no member has opened today's bar yet
            const levels = indexLevels({
              baseLevel,
              members: index.members.map((member) => ({ indexShares: member.indexShares, ...(bars.get(member.instrumentId) ?? { open: null, close: null, previousClose: null }) })),
            });
            if (!levels) return false;
            const bar = await marketDataRepository.lockIndexBar(connection, { indexId: index.indexId, datasetId, sessionId });
            if (bar) {
              await marketDataRepository.updateIndexBar(connection, { indexDailyBarId: bar.indexDailyBarId, close: levels.close });
            } else {
              await marketDataRepository.insertIndexBar(connection, {
                indexId: index.indexId,
                datasetId,
                sessionId,
                open: levels.open,
                close: levels.close,
                previousClose: baseLevel,
                now: nowText,
              });
              logger.info({ event: 'index_bar_opened', index: index.code, sessionDate: day.sessionDate, previousClose: baseLevel });
            }
            return true;
          });
          if (wrote) indexBars += 1;
        } catch (error) {
          failed += 1;
          logger.error({ event: 'index_levels_failed', index: index.code, code: error.code ?? error.message });
        }
      }
      return { indexBars, failed };
    },
  };
}
