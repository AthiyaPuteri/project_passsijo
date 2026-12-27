/**
 * The trading status of a stock NOW. The price feed only writes TRADING and stops when the market
 * closes, so the newest quote alone would say TRADING all night. "Open" is the rule that also decides
 * whether a new order is queued: the current phase accepts orders. A halt or suspension stays.
 */
import { jakartaDate } from '../../shared/time.js';
import { phaseAt } from '../simulator/simulator.rules.js';

/** Reads today's phases once; the answer turns the status of any quote into its status at `now`. */
export async function loadTradingStatus(connection, { marketRepository, venueId, now }) {
  const session = await marketRepository.findSession(connection, { venueId, sessionDate: jakartaDate(now) });
  const phases = session?.opensAt ? await marketRepository.listPhases(connection, session.sessionId) : [];
  const isOpen = Boolean(phaseAt(phases, now)?.acceptsOrders);
  return (quoteStatus) => (quoteStatus === 'TRADING' && !isOpen ? 'CLOSED' : quoteStatus);
}
