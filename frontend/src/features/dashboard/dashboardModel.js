import { translate } from '../../i18n/translate.js';
import { formatInstant } from '../../utils/dates.js';
import { runName } from '../../utils/runs.js';
import { formatIndexChange, sharePercent } from './dashboardFormat.js';
import { DASHBOARD_MESSAGES } from './messages.js';

/**
 * Pure builders: the checked answers of utils/dashboardContract.js become the view models the cards draw. A value the answers do not
 * give stays null (the card says "Belum tersedia"); nothing is invented, estimated or taken from another source.
 */

/** "8 Des 2026" from a UTC instant (the date in Jakarta), or null. */
export function formatDateOnly(instant, language = 'id') {
  const text = formatInstant(instant, { language });
  return text === null ? null : text.split(',')[0];
}

/**
 * The hero's account box: the account's label and the RUN THE CARDS SHOW (the selected run of the workspace, which is the active run unless
 * another one was chosen).
 */
export function buildHero(account, run = account?.activeRun ?? null, language = 'id') {
  if (!account) return null;
  const say = (key, values) => translate(DASHBOARD_MESSAGES, language, key, values);
  if (!run) return { name: account.label, detail: say('hero.noRun') };
  const date = run.startedAt ? formatDateOnly(run.startedAt, language) : null;
  const archived = run.status === 'ARCHIVED';
  const since = date ? say(archived ? 'hero.started' : 'hero.activeSince', { date }) : '';
  return { name: account.label, detail: `${runName(run)}${archived ? say('hero.archived') : ''}${since}` };
}

const minorOf = (value) => BigInt(value.replace('.', ''));

function moneyFromMinor(minor) {
  const negative = minor < 0n;
  const text = (negative ? -minor : minor).toString().padStart(3, '0');
  return `${negative ? '-' : ''}${text.slice(0, -2)}.${text.slice(-2)}`;
}

/**
 * The contract's two identities (openapi.yaml, performance): totalEquity = settledCash + unsettledSellReceivables - unsettledBuyPayables + marketValue,
 * and netProfitLoss = totalEquity - netContributions. They can only be checked when the amounts they need are given. `true` when they hold
 * (or can not be checked because an amount is null), `false` when the numbers contradict the contract.
 */
function isConsistent(performance) {
  if (performance.totalEquity !== null && performance.marketValue !== null) {
    const expected = minorOf(performance.settledCash) + minorOf(performance.unsettledSellReceivables) - minorOf(performance.unsettledBuyPayables) + minorOf(performance.marketValue);
    if (expected !== minorOf(performance.totalEquity)) return false;
  }
  if (performance.totalEquity !== null && performance.netProfitLoss !== null) {
    if (minorOf(performance.totalEquity) - minorOf(performance.netContributions) !== minorOf(performance.netProfitLoss)) return false;
  }
  return true;
}

/**
 * The split of cash and shares: each part as a share of (settled cash + market value). It exists only when both parts are given, neither is
 * negative and the whole is positive; otherwise it is null (the card says it is not available), never a share above 100% or below 0%.
 */
export function buildSplit(settledCash, marketValue) {
  if (settledCash === null || marketValue === null) return { cashShare: null, stockShare: null };
  const cash = minorOf(settledCash);
  const stocks = minorOf(marketValue);
  if (cash < 0n || stocks < 0n || cash + stocks <= 0n) return { cashShare: null, stockShare: null };
  const base = moneyFromMinor(cash + stocks);
  return { cashShare: sharePercent(settledCash, base), stockShare: sharePercent(marketValue, base) };
}

/**
 * Equity card. `performance` is required; `cash` may be missing (its part then stays null). When the numbers contradict the contract's own identities (`consistent` false) the card says so:
 * the values the service gave are still shown as given, never corrected.
 */
export function buildEquity({ performance, cash }) {
  return {
    totalEquity: performance.totalEquity,
    netProfitLoss: performance.netProfitLoss,
    stocks: performance.marketValue,
    buyingPower: cash ? cash.buyingPower : null,
    held: cash ? cash.reservedForBuyOrders : null,
    valuationComplete: performance.valuationComplete,
    valuationStale: performance.valuationStale,
    consistent: isConsistent(performance),
    asOf: performance.asOf,
  };
}

const lotsOf = (quantity, lotSize) => (lotSize && quantity % lotSize === 0 ? quantity / lotSize : null);

/** Positions with their valuation (from the performance holdings, matched by instrument) and their lots (from the instrument rules). */
export function buildPositions({ positions, performance, instruments }) {
  const lotSizes = new Map((instruments ?? []).map((item) => [item.instrumentId, item.lotSize]));
  const holdings = new Map((performance?.holdings ?? []).map((item) => [item.instrumentId, item]));
  return positions.map((position) => {
    const holding = holdings.get(position.instrumentId) ?? null;
    return {
      id: String(position.positionId),
      ticker: position.symbol,
      shares: position.totalQuantity,
      lots: lotsOf(position.totalQuantity, lotSizes.get(position.instrumentId) ?? null),
      averagePrice: position.averageCost,
      lastPrice: holding ? holding.price : null,
      marketValue: holding ? holding.marketValue : null,
      unrealizedProfitLoss: holding ? holding.unrealizedProfitLoss : null,
      priceStale: holding ? holding.isStale : false,
      priceAsOf: holding ? holding.priceAsOf : null,
    };
  });
}

export function buildOrders({ orders, instruments }) {
  const lotSizes = new Map((instruments ?? []).map((item) => [item.instrumentId, item.lotSize]));
  return orders.map((order) => ({
    id: String(order.orderId),
    side: order.side,
    ticker: order.symbol,
    quantity: order.quantity,
    filledQuantity: order.filledQuantity,
    lotSize: lotSizes.get(order.instrumentId) ?? null,
    lots: lotsOf(order.quantity, lotSizes.get(order.instrumentId) ?? null),
    limitPrice: order.limitPrice,
    status: order.status,
    placedAt: order.placedAt,
  }));
}

const levelNumber = (text) => (text === null ? null : Number(text));

/** An index level as an integer of 1/10000 (BigInt), exact: "1248.3700" -> 12483700n. */
function levelMinor(text) {
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0').slice(0, 4));
}

/** a / b rounded half away from zero (BigInt). */
function divideRounded(a, b) {
  const sign = (a < 0n) === (b < 0n) ? 1n : -1n;
  const x = a < 0n ? -a : a;
  const y = b < 0n ? -b : b;
  return sign * ((2n * x + y) / (2n * y));
}

/** The composite index: the simulation's counterpart of IHSG. */
export const COMPOSITE_INDEX = 'SIMCOMP';

/**
 * The composite index, or the first index of the answer when it is not there (the contract does not name a primary one; `isComposite` keeps the card from calling another index the counterpart of IHSG). The change and the percent come from the two closes with exact integer
 * arithmetic (to 2 decimals), and only when both are positive levels; otherwise they are null, never computed from nothing.
 */
export const mainIndex = (indices) => indices.find((item) => item.code === COMPOSITE_INDEX) ?? indices[0] ?? null;

/** The card's figures of the main index (above). */
export function buildIndex({ indices }) {
  const index = mainIndex(indices.indices);
  if (index === null) return null;
  const close = levelNumber(index.close);
  let change = null;
  let percent = null;
  if (index.close !== null && index.previousClose !== null) {
    const now = levelMinor(index.close);
    const before = levelMinor(index.previousClose);
    if (now > 0n && before > 0n) {
      change = Number(divideRounded(now - before, 100n)) / 100; // 1/10000 -> hundredths
      percent = Number(divideRounded((now - before) * 10_000n, before)) / 100; // percent in hundredths
    }
  }
  return { code: index.code, isComposite: index.code === COMPOSITE_INDEX, title: index.name, close, sessionDate: index.sessionDate, isStale: index.isStale, change, percent };
}

/**
 * The closing levels from `from` on as a line in a 100 × 100 box (y grows downwards), or null when there are fewer than two (one level is not a line).
 * The levels are turned into numbers only to place the points; the words use the same figures as the card.
 */
export function buildIndexLine(closes, from) {
  const shown = closes.filter((item) => item.date >= from).map((item) => ({ date: item.date, value: Number(item.close) }));
  if (shown.length < 2) return null;
  const values = shown.map((item) => item.value);
  const high = Math.max(...values);
  const low = Math.min(...values);
  const points = shown.map((item, index) => `${((index / (shown.length - 1)) * 100).toFixed(2)} ${(high === low ? 50 : ((high - item.value) / (high - low)) * 100).toFixed(2)}`);
  return { line: `M${points.join(' L')}`, high, low, first: shown[0], last: shown[shown.length - 1], count: shown.length, up: shown[shown.length - 1].value >= shown[0].value };
}

export function buildResearch(items, language = 'id') {
  return items.map((item) => {
    const date = item.publishedAt ? formatDateOnly(item.publishedAt, language) : null;
    const parts = [item.publisher, date, item.versionNo === null ? null : translate(DASHBOARD_MESSAGES, language, 'research.version', { n: item.versionNo })].filter(Boolean);
    return { id: String(item.documentId), title: item.title, meta: parts.join(', ') };
  });
}

const initialsOf = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() || '?';

export function buildCommunity(items, language = 'id') {
  return items.map((item) => ({
    id: String(item.postId),
    author: item.authorName,
    handle: item.authorHandle ?? null,
    initials: initialsOf(item.authorName),
    when: item.publishedAt ? formatInstant(item.publishedAt, { language }) : null,
    replies: item.replyCount,
    text: item.title ? `${item.title}${/[.!?…]$/.test(item.title) ? '' : '.'} ${item.body}` : item.body,
  }));
}

/** Words for a failed read. Nothing of the server's text, code or body is shown. */
export function describeSectionError(error, language = 'id') {
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  const say = (key) => translate(DASHBOARD_MESSAGES, language, `sectionError.${key}`);
  if (code === 'INVALID_RESPONSE') return say('invalid');
  // 409: the run was reset on the server.
  if ([409, 403, 404, 429].includes(status)) return say(String(status));
  return say('other');
}

export { formatIndexChange };
