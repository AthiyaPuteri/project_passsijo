import { isCanonicalMoney } from './money.js';

/**
 * Readers of the answers the Portofolio is made of (Batch 12b), written from the contract (backend/docs/openapi.yaml, read only):
 *
 *   GET /accounts/{accountId}/performance   equity, profit/loss and the valuation of each holding of ONE run
 *   GET /accounts/{accountId}/cash          cash and buying power of ONE run
 *   GET /accounts/{accountId}/positions     the holdings of ONE run
 *   GET /accounts/{accountId}                the account with ALL its runs (the run before the active one)
 *
 * A reader accepts what the contract promises and refuses (TypeError -> INVALID_RESPONSE in the service) what it does not: it never repairs. Money stays the canonical decimal STRING (never a
 * floating-point number); a money field the contract lets be null stays null (never zero); a quantity is a whole number; every identity the answer carries (account, run) is returned so the
 * service can compare it with what was asked. Fields the contract has but this screen does not show are not read; fields it does not have are ignored, never shown.
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function fail(message) {
  throw new TypeError(message);
}

function object(value, name) {
  if (!isObject(value)) fail(`${name} must be an object.`);
  return value;
}

function id(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) fail(`${name} must be a positive whole number.`);
  return value;
}

function whole(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) fail(`${name} must be a whole number of zero or more.`);
  return value;
}

function flag(value, name) {
  if (typeof value !== 'boolean') fail(`${name} must be true or false.`);
  return value;
}

function text(value, name, max = 200) {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) fail(`${name} must be a short text.`);
  return value;
}

function money(value, name, { nullable = false } = {}) {
  if (value === null && nullable) return null;
  if (!isCanonicalMoney(value)) fail(`${name} must be an amount with two decimals${nullable ? ' or null' : ''}.`);
  return value;
}

function instant(value, name, { nullable = false } = {}) {
  if (value === null && nullable) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) || Number.isNaN(Date.parse(value))) fail(`${name} must be a UTC instant${nullable ? ' or null' : ''}.`);
  return value;
}

function currency(value) {
  if (value !== undefined && value !== 'IDR') fail('currency must be IDR.');
}

/** `GET /accounts/{id}/performance`. Missing prices make `valuationComplete` false and the money fields that need them null; that is kept as null. */
export function normalizePortfolioPerformance(body) {
  const data = object(body, 'performance');
  currency(data.currency);
  const holdings = data.holdings;
  if (!Array.isArray(holdings)) fail('holdings must be a list.');
  const seen = new Set();
  return {
    accountId: id(data.accountId, 'accountId'),
    paperRunId: id(data.paperRunId, 'paperRunId'),
    asOf: instant(data.asOf, 'asOf'),
    valuationComplete: flag(data.valuationComplete, 'valuationComplete'),
    valuationStale: flag(data.valuationStale, 'valuationStale'),
    settledCash: money(data.settledCash, 'settledCash'),
    unsettledSellReceivables: money(data.unsettledSellReceivables, 'unsettledSellReceivables'),
    unsettledBuyPayables: money(data.unsettledBuyPayables, 'unsettledBuyPayables'),
    marketValue: money(data.marketValue, 'marketValue', { nullable: true }),
    totalEquity: money(data.totalEquity, 'totalEquity', { nullable: true }),
    netContributions: money(data.netContributions, 'netContributions'),
    netProfitLoss: money(data.netProfitLoss, 'netProfitLoss', { nullable: true }),
    realizedProfitLoss: money(data.realizedProfitLoss, 'realizedProfitLoss'),
    unrealizedProfitLoss: money(data.unrealizedProfitLoss, 'unrealizedProfitLoss', { nullable: true }),
    holdings: holdings.map((item) => {
      const holding = object(item, 'holding');
      const instrumentId = id(holding.instrumentId, 'instrumentId');
      if (seen.has(instrumentId)) fail('A holding is listed twice.');
      seen.add(instrumentId);
      const price = money(holding.price ?? null, 'price', { nullable: true });
      const holdingValue = money(holding.marketValue ?? null, 'marketValue', { nullable: true });
      if (price === null && holdingValue !== null) fail('A holding has a value but no price.');
      return {
        instrumentId,
        symbol: text(holding.symbol, 'symbol', 40),
        totalQuantity: whole(holding.totalQuantity, 'totalQuantity'),
        price,
        priceAsOf: instant(holding.priceAsOf ?? null, 'priceAsOf', { nullable: true }),
        isStale: flag(holding.isStale, 'isStale'),
        marketValue: holdingValue,
        unrealizedProfitLoss: money(holding.unrealizedProfitLoss ?? null, 'unrealizedProfitLoss', { nullable: true }),
      };
    }),
  };
}

/** `GET /accounts/{id}/cash`. */
export function normalizePortfolioCash(body) {
  const data = object(body, 'cash');
  currency(data.currency);
  if (data.runStatus !== undefined && data.runStatus !== 'ACTIVE' && data.runStatus !== 'ARCHIVED') fail('runStatus must be ACTIVE or ARCHIVED.');
  return {
    accountId: id(data.accountId, 'accountId'),
    paperRunId: id(data.paperRunId, 'paperRunId'),
    runStatus: data.runStatus ?? null,
    asOf: instant(data.asOf, 'asOf'),
    settledCash: money(data.settledCash, 'settledCash'),
    unsettledBuyPayables: money(data.unsettledBuyPayables, 'unsettledBuyPayables'),
    unsettledSellReceivables: money(data.unsettledSellReceivables, 'unsettledSellReceivables'),
    buyingPower: money(data.buyingPower, 'buyingPower'),
    withdrawableCash: money(data.withdrawableCash, 'withdrawableCash'),
  };
}

/** `GET /accounts/{id}/positions`. A quantity that cannot be right (settled above owned, sellable above settled) refuses the whole answer. */
export function normalizePortfolioPositions(body) {
  const data = object(body, 'positions');
  if (!Array.isArray(data.data)) fail('data must be a list.');
  const seen = new Set();
  const seenPositions = new Set();
  return {
    accountId: id(data.accountId, 'accountId'),
    paperRunId: id(data.paperRunId, 'paperRunId'),
    positions: data.data.map((item) => {
      const position = object(item, 'position');
      const instrumentId = id(position.instrumentId, 'instrumentId');
      if (seen.has(instrumentId)) fail('A holding is listed twice.');
      seen.add(instrumentId);
      const positionId = id(position.positionId, 'positionId');
      if (seenPositions.has(positionId)) fail('A position is listed twice.');
      seenPositions.add(positionId);
      const total = whole(position.totalQuantity, 'totalQuantity');
      const settled = position.settledQuantity === undefined ? null : whole(position.settledQuantity, 'settledQuantity');
      const sellable = position.sellableQuantity === undefined || position.sellableQuantity === null ? null : whole(position.sellableQuantity, 'sellableQuantity');
      if (settled !== null && settled > total) fail('Settled shares are above the owned shares.');
      if (sellable !== null && sellable > (settled ?? total)) fail('Sellable shares are above the settled shares.');
      return {
        positionId,
        instrumentId,
        symbol: text(position.symbol, 'symbol', 40),
        name: position.name === undefined || position.name === null ? null : text(position.name, 'name'),
        totalQuantity: total,
        settledQuantity: settled,
        sellableQuantity: sellable,
        averageCost: money(position.averageCost ?? null, 'averageCost', { nullable: true }),
      };
    }),
  };
}

/** `GET /accounts/{id}`: the account with all its runs (the only place the contract lists runs). */
export function normalizeAccountRuns(body) {
  const data = object(body, 'account');
  if (!Array.isArray(data.runs)) fail('runs must be a list.');
  const seen = new Set();
  return {
    accountId: id(data.accountId, 'accountId'),
    runs: data.runs.map((item) => {
      const run = object(item, 'run');
      const paperRunId = id(run.paperRunId, 'paperRunId');
      if (seen.has(paperRunId)) fail('A run is listed twice.');
      seen.add(paperRunId);
      if (run.status !== 'ACTIVE' && run.status !== 'ARCHIVED') fail('A run is ACTIVE or ARCHIVED.');
      return { paperRunId, runNumber: run.runNumber === undefined || run.runNumber === null ? null : id(run.runNumber, 'runNumber'), status: run.status, startedAt: instant(run.startedAt, 'startedAt'), endedAt: instant(run.endedAt ?? null, 'endedAt', { nullable: true }) };
    }),
  };
}
