/**
 * `npm run seed:market` (DEV, and a new AWS TEST server through infra/aws/setup-database.sh) — fills the synthetic market history the charts need.
 *
 * The database template ships only one or two daily bars per stock, so the stock charts
 * (1 bln ... 1 thn) and the index charts are nearly empty after `db:build`. This script adds,
 * first the EXTRA_STOCKS (the template has six stocks), then for dataset MARKET_DATASET_ID, from the
 * first trading day of 2025 (or the day a stock was listed) up to the last closed session:
 * - one final daily bar per stock per trading day (open, high, low, close, previous close, limits,
 *   volume, frequency, turnover), on valid price steps and inside the daily price limits;
 * - one closing quote per stock per trading day, so the newest price is the newest close and the
 *   worker continues from there the next trading day (plus a SUSPENDED quote for a stock whose
 *   suspension is still open);
 * - the daily levels of every index, chain-linked from the stock bars (same rule as the worker);
 *   the existing index bars of the dataset are replaced so the series has no jumps.
 *
 * The path goes through every price the seed already has (bars and quotes of March 2026), so the
 * seeded orders, fills and positions still match the chart. Suspended days have no bar, and a
 * stock suspended until further notice (DGTL) stops at its last trading day.
 *
 * Repeatable: the random numbers come from draw() (SHA-256 of fixed parts), never Math.random().
 * Run it after `npm run db:build -- --yes` and `npm run seed:dev`. Running it again only adds what
 * is missing (for example days the worker was off): existing bars and quotes are kept as they are.
 */
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/oracle.js';
import { createSilentLogger } from '../src/shared/logger.js';
import { indexLevels } from '../src/modules/simulator/indexLevels.rules.js';
import { bidAsk, draw } from '../src/modules/simulator/simulator.rules.js';
import { priceLimits, tickFor } from '../src/modules/trading/trading.rules.js';

const START_DATE = '2025-01-02';
const TS = 'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"';

/**
 * Character of each stock: daily volatility, typical volume, and where the path starts and ends
 * relative to the nearest seeded price (start: first trading day of 2025, end: today).
 */
const PROFILE = {
  BNSA: { sigma: 0.016, volume: 48_000_000, startFactor: 0.84, endFactor: 1.14 },
  BMDK: { sigma: 0.018, volume: 22_000_000, startFactor: 1.1, endFactor: 1.08 },
  TLNK: { sigma: 0.015, volume: 66_000_000, startFactor: 1.12, endFactor: 0.94 },
  PNGN: { sigma: 0.014, volume: 7_400_000, startFactor: 0.8, endFactor: 1.11 },
  SURY: { sigma: 0.026, volume: 31_000_000, startFactor: 1.25, endFactor: 0.86 },
  DGTL: { sigma: 0.035, volume: 9_000_000, startFactor: 1.9, endFactor: 1 },
};

/**
 * More made-up companies, so the market looks like a market: big and small, calm and wild, rising
 * and falling, two of them listed later. `price` is the price halfway the period, in rupiah.
 */
const EXTRA_STOCKS = [
  { symbol: 'BSYN', name: 'PT Bank Syariah Amanah Nusa Tbk (SIM)', sector: 'SIM-FIN-BANK', shares: 46_000_000_000, sigma: 0.018, volume: 34_000_000, price: 2640, startFactor: 0.82, endFactor: 1.12 },
  { symbol: 'BDGC', name: 'PT Bank Digital Cakrawala Tbk (SIM)', sector: 'SIM-FIN-BANK', board: 'SIM-DEV', shares: 13_800_000_000, listed: '2025-07-08', sigma: 0.038, volume: 88_000_000, price: 186, startFactor: 0.72, endFactor: 1.35 },
  { symbol: 'SEHT', name: 'PT Sehat Nusantara Medika Tbk (SIM)', sector: 'SIM-HEALTH', shares: 14_500_000_000, sigma: 0.015, volume: 12_000_000, price: 2350, startFactor: 0.78, endFactor: 1.21 },
  { symbol: 'FRMA', name: 'PT Farma Husada Sejati Tbk (SIM)', sector: 'SIM-HEALTH', shares: 46_800_000_000, sigma: 0.012, volume: 28_000_000, price: 1280, startFactor: 1.18, endFactor: 0.97 },
  { symbol: 'TMBG', name: 'PT Tambang Bara Khatulistiwa Tbk (SIM)', sector: 'SIM-ENE', shares: 11_200_000_000, sigma: 0.024, volume: 19_000_000, price: 8900, startFactor: 1.34, endFactor: 0.88 },
  { symbol: 'LMNS', name: 'PT Listrik Mandiri Nusantara Tbk (SIM)', sector: 'SIM-ENE', shares: 40_000_000_000, sigma: 0.012, volume: 25_000_000, price: 1015, startFactor: 0.93, endFactor: 1.09 },
  { symbol: 'LGMR', name: 'PT Logam Mulia Rimba Tbk (SIM)', sector: 'SIM-BASIC', shares: 24_000_000_000, sigma: 0.026, volume: 52_000_000, price: 3450, startFactor: 0.46, endFactor: 1.38 },
  { symbol: 'SMNC', name: 'PT Semen Cakra Nusa Tbk (SIM)', sector: 'SIM-BASIC', shares: 6_700_000_000, sigma: 0.015, volume: 8_200_000, price: 3180, startFactor: 1.31, endFactor: 0.83 },
  { symbol: 'KPSB', name: 'PT Kelapa Sawit Borneo Tbk (SIM)', sector: 'SIM-CONS', shares: 15_800_000_000, sigma: 0.019, volume: 16_000_000, price: 1640, startFactor: 0.88, endFactor: 1.17 },
  { symbol: 'RTLM', name: 'PT Retel Maju Sejahtera Tbk (SIM)', sector: 'SIM-CONS', shares: 41_500_000_000, sigma: 0.014, volume: 31_000_000, price: 2780, startFactor: 1.08, endFactor: 0.91 },
  { symbol: 'OTKB', name: 'PT Otomotif Karya Bersama Tbk (SIM)', sector: 'SIM-CYC', shares: 40_400_000_000, sigma: 0.013, volume: 36_000_000, price: 5150, startFactor: 0.95, endFactor: 1.05 },
  { symbol: 'HTWN', name: 'PT Hotel Wisata Nirwana Tbk (SIM)', sector: 'SIM-CYC', board: 'SIM-DEV', shares: 9_600_000_000, sigma: 0.032, volume: 47_000_000, price: 98, startFactor: 0.66, endFactor: 1.52 },
  { symbol: 'GRYA', name: 'PT Griya Kencana Properti Tbk (SIM)', sector: 'SIM-PROP', shares: 48_100_000_000, sigma: 0.021, volume: 58_000_000, price: 412, startFactor: 1.22, endFactor: 0.86 },
  { symbol: 'JLTN', name: 'PT Jalan Tol Lintas Nusa Tbk (SIM)', sector: 'SIM-INFRA', shares: 7_250_000_000, sigma: 0.012, volume: 9_100_000, price: 4480, startFactor: 0.97, endFactor: 1.06 },
  { symbol: 'KRGO', name: 'PT Kargo Lintas Samudra Tbk (SIM)', sector: 'SIM-TRANS', shares: 12_600_000_000, sigma: 0.024, volume: 41_000_000, price: 640, startFactor: 0.7, endFactor: 1.24 },
  { symbol: 'MPLS', name: 'PT Media Pulsa Kreatif Tbk (SIM)', sector: 'SIM-TECH', board: 'SIM-DEV', shares: 5_400_000_000, listed: '2026-02-10', sigma: 0.036, volume: 39_000_000, price: 1350, startFactor: 0.63, endFactor: 0.81 },
];
/** Sectors the template does not have yet. */
const EXTRA_SECTORS = {
  'SIM-HEALTH': 'Kesehatan',
  'SIM-BASIC': 'Barang Baku',
  'SIM-CYC': 'Barang Konsumen Non-Primer',
  'SIM-PROP': 'Properti & Real Estat',
  'SIM-INFRA': 'Infrastruktur',
  'SIM-TRANS': 'Transportasi & Logistik',
};
for (const stock of EXTRA_STOCKS) PROFILE[stock.symbol] = stock;
const DEFAULT_PROFILE = { sigma: 0.018, volume: 10_000_000, startFactor: 1, endFactor: 1 };
/** Index level of today when the dataset has no index bar yet. */
const DEFAULT_INDEX_CLOSE = { SIMCOMP: 7250, SIMBANK: 1530, SIM30: 975 };

const RUPIAH = 100n;
const toMinor = (value) => BigInt(Math.round(Number(value) * 100));
const toBind = (minor) => Number(minor) / 100;

/** A standard normal number from two repeatable draws (Box-Muller). */
function normal(...parts) {
  const u1 = Math.max(draw(...parts, 'u1'), 1e-12);
  const u2 = draw(...parts, 'u2');
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Rounds a price to a valid price step: down, up or to the nearest. */
function onStep(priceMinor, stepRules, mode = 'nearest') {
  const p = priceMinor < RUPIAH ? RUPIAH : priceMinor;
  const tick = tickFor(p, stepRules);
  const down = p - (p % tick);
  if (down === p) return p;
  if (mode === 'down') return down;
  const up = down + tick;
  const upValid = up - (up % tickFor(up, stepRules)) === up ? up : up + tickFor(up, stepRules) - (up % tickFor(up, stepRules));
  if (mode === 'up') return upValid;
  return p - down < upValid - p ? down : upValid;
}

const clamp = (value, low, high) => (value < low ? low : value > high ? high : value);

async function rows(connection, sql, binds = {}) {
  return (await connection.execute(sql, binds)).rows;
}

/** Adds the EXTRA_STOCKS that are not there yet, with the trading rules of the first stock. Returns how many. */
async function addStocks(connection, venueId) {
  for (const [code, name] of Object.entries(EXTRA_SECTORS)) {
    await connection.execute(
      `INSERT INTO bns_sector (code, name, classification_scheme, scheme_version)
       SELECT :code, :name, 'SIM-SECTOR', '1' FROM dual WHERE NOT EXISTS (SELECT 1 FROM bns_sector WHERE code = :code)`,
      { code, name },
    );
  }
  let added = 0;
  for (const { symbol, name, sector, board = 'SIM-MAIN', shares, listed = '2025-01-01' } of EXTRA_STOCKS) {
    const result = await connection.execute(
      `INSERT INTO bns_instrument (venue_id, symbol, name, asset_type, currency, status)
       SELECT :venueId, :symbol, :name, 'EQUITY', 'IDR', 'ACTIVE' FROM dual
        WHERE NOT EXISTS (SELECT 1 FROM bns_instrument WHERE venue_id = :venueId AND symbol = :symbol)`,
      { venueId, symbol, name },
    );
    if (result.rowsAffected === 0) continue;
    added += 1;
    const key = { venueId, symbol, listed };
    const id = '(SELECT instrument_id FROM bns_instrument WHERE venue_id = :venueId AND symbol = :symbol)';
    const from = "TO_DATE(:listed, 'YYYY-MM-DD')";
    await connection.execute(
      `INSERT INTO bns_instrument_rule (instrument_id, effective_from, lot_size, price_step_rules, settlement_days, price_limit_method, price_limit_parameters, rule_source_reference)
       SELECT ${id}, CAST(${from} AS TIMESTAMP) - INTERVAL '7' HOUR, lot_size, price_step_rules, settlement_days, price_limit_method, price_limit_parameters, rule_source_reference
         FROM bns_instrument_rule WHERE instrument_id = (SELECT MIN(instrument_id) FROM bns_instrument WHERE venue_id = :venueId) AND effective_to IS NULL`,
      key,
    );
    await connection.execute(
      `INSERT INTO bns_instrument_sector_assignment (instrument_id, sector_id, valid_from, source_reference)
       SELECT ${id}, sector_id, ${from}, 'SIM-SECTOR v1' FROM bns_sector WHERE code = :sector`,
      { ...key, sector },
    );
    await connection.execute(
      `INSERT INTO bns_instrument_board_assignment (instrument_id, board_id, valid_from, source_reference)
       SELECT ${id}, board_id, ${from}, 'SIM board list v1' FROM bns_listing_board WHERE code = :board`,
      { ...key, board },
    );
    // Every stock is in the composite index; banks also in the bank index, the main board also in SIM30.
    const indices = ['SIMCOMP', ...(sector === 'SIM-FIN-BANK' ? ['SIMBANK'] : []), ...(board === 'SIM-MAIN' ? ['SIM30'] : [])];
    for (const index of indices) {
      await connection.execute(
        `INSERT INTO bns_index_constituent (index_id, instrument_id, index_shares, valid_from)
         SELECT index_id, ${id}, :shares, ${from} FROM bns_market_index WHERE code = :index_code`,
        { ...key, shares, index_code: index },
      );
    }
  }
  return added;
}

async function loadState(connection, datasetId, venueId) {
  const sessions = await rows(
    connection,
    `SELECT session_id, TO_CHAR(session_date, 'YYYY-MM-DD') AS d, TO_CHAR(closes_at, '${TS}') AS closes_at
       FROM bns_trading_session
      WHERE venue_id = :venueId AND opens_at IS NOT NULL
        AND session_date >= TO_DATE(:startDate, 'YYYY-MM-DD') AND closes_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP)
      ORDER BY session_date`,
    { venueId, startDate: START_DATE },
  );
  const instruments = await rows(
    connection,
    `SELECT i.instrument_id, i.symbol, r.instrument_rule_id, r.price_step_rules, r.price_limit_method, r.price_limit_parameters
       FROM bns_instrument i
       JOIN bns_instrument_rule r ON r.instrument_id = i.instrument_id AND r.effective_to IS NULL
      WHERE i.venue_id = :venueId
      ORDER BY i.instrument_id`,
    { venueId },
  );
  const bars = await rows(
    connection,
    `SELECT b.market_daily_bar_id, b.instrument_id, TO_CHAR(s.session_date, 'YYYY-MM-DD') AS d, b.close_price, b.previous_close
       FROM bns_market_daily_bar b JOIN bns_trading_session s ON s.session_id = b.session_id
      WHERE b.dataset_id = :datasetId`,
    { datasetId },
  );
  const quotes = await rows(
    connection,
    `SELECT instrument_id, TO_CHAR(observed_at, '${TS}') AS observed_at, last_price, source_event_key
       FROM bns_market_quote WHERE dataset_id = :datasetId ORDER BY observed_at`,
    { datasetId },
  );
  const suspensions = await rows(
    connection,
    `SELECT instrument_id, TO_CHAR(starts_at, '${TS}') AS starts_at, TO_CHAR(ends_at, '${TS}') AS ends_at FROM bns_instrument_suspension`,
  );
  const members = await rows(
    connection,
    `SELECT x.index_id, x.code, c.instrument_id, c.index_shares,
            TO_CHAR(c.valid_from, 'YYYY-MM-DD') AS valid_from, TO_CHAR(c.valid_to, 'YYYY-MM-DD') AS valid_to
       FROM bns_market_index x JOIN bns_index_constituent c ON c.index_id = x.index_id
      ORDER BY x.index_id`,
  );
  const lastIndexClose = await rows(
    connection,
    `SELECT x.code, b.close_level
       FROM bns_index_daily_bar b
       JOIN bns_market_index x ON x.index_id = b.index_id
       JOIN bns_trading_session s ON s.session_id = b.session_id
      WHERE b.dataset_id = :datasetId AND b.close_level IS NOT NULL
        AND s.session_date = (SELECT MAX(s2.session_date) FROM bns_index_daily_bar b2 JOIN bns_trading_session s2 ON s2.session_id = b2.session_id
                               WHERE b2.index_id = b.index_id AND b2.dataset_id = b.dataset_id AND b2.close_level IS NOT NULL)`,
    { datasetId },
  );
  return { sessions, instruments, bars, quotes, suspensions, members, lastIndexClose };
}

/** Jakarta date of a UTC ISO timestamp. */
const jakartaDay = (iso) => new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * The trading days of one stock and the closes the seed already fixes on some of them.
 * Bar close -> that day; bar previous close -> the trading day before; quote -> its day (last one wins).
 */
function anchorsFor(instrument, days, state) {
  const index = new Map(days.map((day, i) => [day.d, i]));
  const anchors = new Map();
  for (const quote of state.quotes.filter((q) => q.INSTRUMENT_ID === instrument.INSTRUMENT_ID)) {
    const i = index.get(jakartaDay(quote.OBSERVED_AT));
    if (i !== undefined) anchors.set(i, toMinor(quote.LAST_PRICE));
  }
  for (const bar of state.bars.filter((b) => b.INSTRUMENT_ID === instrument.INSTRUMENT_ID)) {
    const i = index.get(bar.D);
    if (i !== undefined && bar.CLOSE_PRICE !== null) anchors.set(i, toMinor(bar.CLOSE_PRICE));
    // Previous close -> the stock's last trading day before the bar (also for a bar on a suspended day, like DGTL).
    const before = days.findLastIndex((day) => day.d < bar.D);
    if (bar.PREVIOUS_CLOSE !== null && before >= 0 && !anchors.has(before)) anchors.set(before, toMinor(bar.PREVIOUS_CLOSE));
  }
  return anchors;
}

/** Closes for every day: a random walk in log price that passes exactly through the anchors (Brownian bridge). */
function closePath(symbol, count, anchors, profile) {
  const known = [...anchors.entries()].sort((a, b) => a[0] - b[0]);
  if (known.length === 0) known.push([Math.floor(count / 2), BigInt(profile.price ?? 1000) * RUPIAH]);
  const points = [...known];
  if (points[0][0] !== 0) points.unshift([0, BigInt(Math.round(Number(points[0][1]) * profile.startFactor))]);
  const last = points[points.length - 1];
  if (last[0] !== count - 1) points.push([count - 1, BigInt(Math.round(Number(last[1]) * profile.endFactor))]);

  const logs = new Array(count);
  for (let p = 0; p < points.length - 1; p += 1) {
    const [a, priceA] = points[p];
    const [b, priceB] = points[p + 1];
    const la = Math.log(Number(priceA));
    const lb = Math.log(Number(priceB));
    const walk = [0];
    for (let k = a + 1; k <= b; k += 1) walk.push(walk[walk.length - 1] + profile.sigma * normal('ret', symbol, k));
    const n = b - a;
    for (let k = 0; k <= n; k += 1) logs[a + k] = la + walk[k] - (k / n) * (walk[n] - (lb - la));
  }
  return logs.map((value, i) => (anchors.has(i) ? anchors.get(i) : BigInt(Math.round(Math.exp(value)))));
}

function buildStock(instrument, sessions, state, datasetId) {
  const symbol = instrument.SYMBOL;
  const profile = PROFILE[symbol] ?? DEFAULT_PROFILE;
  const stepRules = JSON.parse(instrument.PRICE_STEP_RULES);
  const limitParameters = JSON.parse(instrument.PRICE_LIMIT_PARAMETERS);
  const suspended = state.suspensions
    .filter((s) => s.INSTRUMENT_ID === instrument.INSTRUMENT_ID)
    .map((s) => ({ from: s.STARTS_AT, to: s.ENDS_AT }));
  const isSuspended = (day) => suspended.some((s) => s.from <= day.CLOSES_AT && (s.to === null || s.to > day.CLOSES_AT));
  const days = sessions.filter((day) => day.D >= (profile.listed ?? START_DATE) && !isSuspended(day)).map((day) => ({ ...day, d: day.D }));
  if (days.length === 0) return { bars: [], quotes: [], updates: [], closes: new Map() };

  const raw = closePath(symbol, days.length, anchorsFor(instrument, days, state), profile);
  const existing = new Map(state.bars.filter((b) => b.INSTRUMENT_ID === instrument.INSTRUMENT_ID).map((b) => [b.D, b]));
  const own = state.quotes.filter((q) => q.INSTRUMENT_ID === instrument.INSTRUMENT_ID);
  const seededQuoteDays = new Set(own.filter((q) => !q.SOURCE_EVENT_KEY.startsWith('hist:')).map((q) => jakartaDay(q.OBSERVED_AT)));
  const historyKeys = new Set(own.map((q) => q.SOURCE_EVENT_KEY));
  const bars = [];
  const updates = [];
  const quotes = [];
  const closes = new Map();
  let previous = onStep(raw[0], stepRules);

  days.forEach((day, i) => {
    const limits = priceLimits({ referenceMinor: previous, method: instrument.PRICE_LIMIT_METHOD, parameters: limitParameters, stepRules });
    const close = clamp(onStep(raw[i], stepRules), limits.lowerMinor, limits.upperMinor);
    const gap = 1 + 0.35 * profile.sigma * normal('open', symbol, i);
    const open = clamp(onStep(BigInt(Math.round(Number(previous) * gap)), stepRules), limits.lowerMinor, limits.upperMinor);
    const top = open > close ? open : close;
    const bottom = open < close ? open : close;
    const high = clamp(onStep(BigInt(Math.round(Number(top) * (1 + Math.abs(normal('high', symbol, i)) * profile.sigma * 0.45))), stepRules, 'up'), top, limits.upperMinor);
    const low = clamp(onStep(BigInt(Math.round(Number(bottom) * (1 - Math.abs(normal('low', symbol, i)) * profile.sigma * 0.45))), stepRules, 'down'), limits.lowerMinor, bottom);
    const move = Math.abs(Number(close - previous)) / Number(previous) / profile.sigma;
    const lots = Math.max(1, Math.round((profile.volume / 100) * (0.55 + 1.1 * draw('vol', symbol, i)) * (1 + 0.35 * Math.min(move, 3))));
    const volume = lots * 100;
    const typical = (high + low + close) / 3n;
    const row = {
      instrumentId: instrument.INSTRUMENT_ID,
      datasetId,
      sessionId: day.SESSION_ID,
      open: toBind(open),
      high: toBind(high),
      low: toBind(low),
      close: toBind(close),
      previousClose: toBind(previous),
      volume,
      frequency: Math.max(1, Math.round(lots / (12 + 30 * draw('freq', symbol, i)))),
      turnover: toBind(BigInt(volume) * typical),
      upper: toBind(limits.upperMinor),
      lower: toBind(limits.lowerMinor),
      ruleId: instrument.INSTRUMENT_RULE_ID,
      availableAt: day.CLOSES_AT,
    };
    const seeded = existing.get(day.d);
    if (!seeded) bars.push(row);
    else if (seeded.CLOSE_PRICE === null) updates.push({ ...row, barId: seeded.MARKET_DAILY_BAR_ID });
    const key = `hist:${instrument.INSTRUMENT_ID}:${day.d}`;
    if (!historyKeys.has(key) && (!seededQuoteDays.has(day.d) || i === days.length - 1)) {
      const { bidMinor, askMinor } = bidAsk({ priceMinor: close, stepRules, lowerMinor: limits.lowerMinor });
      quotes.push({
        datasetId,
        instrumentId: instrument.INSTRUMENT_ID,
        key,
        observedAt: new Date(new Date(day.CLOSES_AT).getTime() - 60_000).toISOString(),
        last: toBind(close),
        bid: toBind(bidMinor),
        ask: toBind(askMinor),
        sequence: 2000 + i,
        status: 'TRADING',
      });
    }
    closes.set(day.d, { open: toBind(open), close: toBind(close), high: toBind(high), low: toBind(low), previousClose: toBind(previous) });
    previous = close;
  });
  // A suspension that is still open: the newest quote says SUSPENDED (the app shows the status of the newest quote).
  const open = suspended.find((s) => s.to === null && s.from > days[days.length - 1].CLOSES_AT);
  const suspendedKey = `hist:${instrument.INSTRUMENT_ID}:suspended`;
  if (open && !historyKeys.has(suspendedKey)) {
    quotes.push({
      datasetId,
      instrumentId: instrument.INSTRUMENT_ID,
      key: suspendedKey,
      observedAt: open.from,
      last: toBind(previous),
      bid: null,
      ask: null,
      sequence: 2000 + days.length,
      status: 'SUSPENDED',
    });
  }
  return { bars, updates, quotes, closes };
}

function buildIndices(sessions, state, stockCloses, datasetId) {
  const byIndex = new Map();
  for (const member of state.members) {
    if (!byIndex.has(member.INDEX_ID)) byIndex.set(member.INDEX_ID, { code: member.CODE, members: [] });
    byIndex.get(member.INDEX_ID).members.push(member);
  }
  const target = new Map(state.lastIndexClose.map((row) => [row.CODE, Number(row.CLOSE_LEVEL)]));
  const out = [];
  for (const [indexId, { code, members }] of byIndex) {
    const series = [];
    let level = 1;
    for (const day of sessions) {
      const active = members.filter((m) => m.VALID_FROM <= day.D && (m.VALID_TO === null || m.VALID_TO > day.D));
      const pick = (field) =>
        active
          .map((m) => ({ m, bar: stockCloses.get(m.INSTRUMENT_ID)?.get(day.D) }))
          .filter(({ bar }) => bar)
          .map(({ m, bar }) => ({ indexShares: Number(m.INDEX_SHARES), open: String(bar.open), close: String(bar[field]), previousClose: String(bar.previousClose) }));
      const levels = indexLevels({ baseLevel: level, members: pick('close') });
      if (!levels) continue;
      const high = indexLevels({ baseLevel: level, members: pick('high') }).close;
      const low = indexLevels({ baseLevel: level, members: pick('low') }).close;
      series.push({ sessionId: day.SESSION_ID, availableAt: day.CLOSES_AT, previous: level, open: levels.open, close: levels.close, high: Math.max(high, levels.open, levels.close), low: Math.min(low, levels.open, levels.close) });
      level = levels.close;
    }
    if (series.length === 0) continue;
    const scale = (target.get(code) ?? DEFAULT_INDEX_CLOSE[code] ?? 1000) / series[series.length - 1].close;
    const r4 = (value) => Math.round(value * scale * 10000) / 10000;
    for (const row of series) {
      out.push({ indexId, datasetId, sessionId: row.sessionId, open: r4(row.open), high: r4(row.high), low: r4(row.low), close: r4(row.close), previous: r4(row.previous), availableAt: row.availableAt });
    }
  }
  return out;
}

async function main() {
  const config = loadConfig(process.env);
  if (!['DEV', 'TEST'].includes(config.bionsEnv) || config.isProduction) throw new Error('seed:market only runs with BIONS_ENV=DEV or TEST and a non-production NODE_ENV.');
  const { datasetId, venueId } = config.market;
  const db = await createDatabase(config.db, createSilentLogger());
  try {
    const summary = await db.withTransaction(async (connection) => {
      const stocks = await addStocks(connection, venueId);
      const state = await loadState(connection, datasetId, venueId);
      if (state.sessions.length === 0) throw new Error('No closed trading session since 2025 in the calendar.');

      const stockCloses = new Map();
      const bars = [];
      const updates = [];
      const quotes = [];
      for (const instrument of state.instruments) {
        const built = buildStock(instrument, state.sessions, state, datasetId);
        bars.push(...built.bars);
        updates.push(...built.updates);
        quotes.push(...built.quotes);
        stockCloses.set(instrument.INSTRUMENT_ID, built.closes);
      }
      const indexBars = buildIndices(state.sessions, state, stockCloses, datasetId);

      const barSql = `INSERT INTO bns_market_daily_bar (instrument_id, dataset_id, session_id, revision_no, open_price, high_price, low_price,
                         close_price, previous_close, volume, frequency, turnover, limit_reference_price, upper_limit, lower_limit,
                         instrument_rule_id, is_final, available_at)
                      VALUES (:instrumentId, :datasetId, :sessionId, 1, :open, :high, :low, :close, :previousClose, :volume, :frequency,
                         :turnover, :previousClose, :upper, :lower, :ruleId, 1, TO_TIMESTAMP(:availableAt, '${TS}'))`;
      if (bars.length) await connection.executeMany(barSql, bars);
      for (const row of updates) {
        await connection.execute(
          `UPDATE bns_market_daily_bar
              SET open_price = :open, high_price = :high, low_price = :low, close_price = :close, previous_close = :previousClose,
                  limit_reference_price = :previousClose, upper_limit = :upper, lower_limit = :lower, volume = :volume,
                  frequency = :frequency, turnover = :turnover, is_final = 1
            WHERE market_daily_bar_id = :barId`,
          { open: row.open, high: row.high, low: row.low, close: row.close, previousClose: row.previousClose, upper: row.upper, lower: row.lower, volume: row.volume, frequency: row.frequency, turnover: row.turnover, barId: row.barId },
        );
      }
      const quoteSql = `INSERT INTO bns_market_quote (dataset_id, instrument_id, source_event_key, observed_at, received_at, last_price, bid_price, ask_price, trading_status, source_sequence)
           VALUES (:datasetId, :instrumentId, :key, TO_TIMESTAMP(:observedAt, '${TS}'), TO_TIMESTAMP(:observedAt, '${TS}'), :last, :bid, :ask, :status, :sequence)`;
      const priced = quotes.filter((quote) => quote.bid !== null);
      if (priced.length) await connection.executeMany(quoteSql, priced);
      for (const quote of quotes.filter((row) => row.bid === null)) await connection.execute(quoteSql, quote);
      await connection.execute(`DELETE FROM bns_index_daily_bar WHERE dataset_id = :datasetId`, { datasetId });
      if (indexBars.length) {
        await connection.executeMany(
          `INSERT INTO bns_index_daily_bar (index_id, dataset_id, session_id, revision_no, open_level, high_level, low_level, close_level, previous_close, available_at)
           VALUES (:indexId, :datasetId, :sessionId, 1, :open, :high, :low, :close, :previous, TO_TIMESTAMP(:availableAt, '${TS}'))`,
          indexBars,
        );
      }
      return { stocks, days: state.sessions.length, bars: bars.length, updated: updates.length, quotes: quotes.length, indexBars: indexBars.length, from: state.sessions[0].D, to: state.sessions[state.sessions.length - 1].D };
    });
    console.log(
      `Market history ${summary.from} .. ${summary.to} (${summary.days} trading days): ${summary.stocks} stocks added, ${summary.bars} daily bars added, ${summary.updated} completed, ` +
        `${summary.quotes} closing quotes, ${summary.indexBars} index levels.`,
    );
  } finally {
    await db.close(0);
  }
}

main().catch((error) => {
  console.error(`seed:market failed: ${error.message}`);
  process.exitCode = 1;
});
