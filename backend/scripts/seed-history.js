/**
 * `npm run seed:history` (DEV only) — two years of made-up customers, trading, community and support.
 *
 * Nothing about money is written by hand: every order, cancel, top-up and reset goes through the
 * same services as the API, and matching, settlement and expiry through the same jobs as the
 * worker, only with their clock set to that moment in the past. So holds, fees, journals, positions
 * and T+2 are right by construction, and `npm run check:data` must still pass afterwards.
 *
 * Who the customers are and what they write: seed-history-content.js. sim.budi and sim.sari get a
 * longer history too; sim.rina stays an empty account on purpose. All customers of this script can
 * sign in with DEV_DEMO_PASSWORD. No e-mail or push is sent.
 *
 * Before: `npm run seed:market` (prices up to the last closed day), a backup
 * (docs/runbooks/backup-restore.md: ledger rows can never be deleted), and STOP THE WORKER, which
 * would otherwise expire and announce the past orders today; the script checks this.
 * A second run changes nothing. A run that stopped halfway cannot continue: restore the backup.
 */
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/oracle.js';
import { authRepository } from '../src/modules/identity/auth.repository.js';
import { createPasswordService } from '../src/modules/identity/passwords.js';
import { createDocumentsService } from '../src/modules/documents/documents.service.js';
import { documentsRepository } from '../src/modules/documents/documents.repository.js';
import { outboxRepository } from '../src/modules/ops/outbox.repository.js';
import { QUESTIONNAIRE_VERSION } from '../src/modules/onboarding/onboarding.rules.js';
import { bidAsk, draw } from '../src/modules/simulator/simulator.rules.js';
import { tickFor } from '../src/modules/trading/trading.rules.js';
import { createServices } from '../src/services.js';
import { createFixedClock } from '../src/shared/clock.js';
import { AppError } from '../src/shared/errors.js';
import { createFileStorage } from '../src/shared/fileStorage.js';
import { createSilentLogger } from '../src/shared/logger.js';
import { minorToMoney, moneyToMinor } from '../src/shared/money.js';
import { createOutboxHandlers, createWorkerJobs } from '../src/workerJobs.js';
import { BAD_POSTS, CASES, CUSTOMERS, POSTS, priceAt, REPLIES, STYLES, TOPICS, turningPoints } from './seed-history-content.js';

const TS = 'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const LOT = 100;
/** Customers replayed at the same time; each uses one connection at a time. */
const WIDTH = 8;
/** The first published terms start on this day: earlier accounts were opened before the online application existed. */
const TERMS_FROM = '2026-01-01';

/** Milliseconds of a Jakarta date plus minutes after midnight. */
const wib = (date, minutes) => Date.parse(`${date}T00:00:00+07:00`) + minutes * MINUTE;
const iso = (time) => new Date(time).toISOString();
const pick = (list, random) => list[Math.floor(random * list.length)];
const toSen = (value) => BigInt(Math.round(Number(value) * 100));
const onStep = (price, rules) => price - (price % tickFor(price, rules));

/** A repeatable Idempotency-Key in the usual UUID form. */
function keyOf(...parts) {
  const h = createHash('sha256').update(['seed:history', ...parts].join('|')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Runs `work` for every item, at most `width` at a time. */
async function inParallel(items, width, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: width }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

const moveTo = (clock, time) => {
  const wait = time - clock.now().getTime();
  if (wait > 0) clock.advance(wait);
};

/** Runs planned things in time order; they may plan more. Time never goes back, so the ledger stays in order. */
async function runAgenda(agenda, clock) {
  while (agenda.length) {
    let first = 0;
    for (let i = 1; i < agenda.length; i += 1) if (agenda[i].time < agenda[first].time) first = i;
    const [{ time, run }] = agenda.splice(first, 1);
    moveTo(clock, time);
    await run();
  }
}

/** A refusal by a business rule is part of the story; anything else is a mistake and stops the run. */
async function allowRefusal(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError && error.status < 500) return null;
    throw error;
  }
}

async function loadWorld(connection, { datasetId, venueId }) {
  const rows = async (sql, binds = {}) => (await connection.execute(sql, binds)).rows;
  const sessions = await rows(
    `SELECT s.session_id, TO_CHAR(s.session_date, 'YYYY-MM-DD') AS d, TO_CHAR(s.closes_at, '${TS}') AS closes_at,
            TO_CHAR(p.starts_at, '${TS}') AS starts_at, TO_CHAR(p.ends_at, '${TS}') AS ends_at
       FROM bns_trading_session s JOIN bns_session_phase p ON p.session_id = s.session_id AND p.allows_matching = 1
      WHERE s.venue_id = :venueId AND s.opens_at IS NOT NULL AND s.session_date >= DATE '2025-01-02' AND s.closes_at <= SYS_EXTRACT_UTC(SYSTIMESTAMP)
      ORDER BY p.starts_at`,
    { venueId },
  );
  const byId = new Map();
  for (const row of sessions) {
    if (!byId.has(row.SESSION_ID)) byId.set(row.SESSION_ID, { index: byId.size, date: row.D, closes: Date.parse(row.CLOSES_AT), phases: [] });
    byId.get(row.SESSION_ID).phases.push([Date.parse(row.STARTS_AT), Date.parse(row.ENDS_AT)]);
  }
  const stocks = (
    await rows(
      `SELECT i.instrument_id, i.symbol, i.name, r.price_step_rules FROM bns_instrument i
         JOIN bns_instrument_rule r ON r.instrument_id = i.instrument_id AND r.effective_to IS NULL
        WHERE i.venue_id = :venueId ORDER BY i.instrument_id`,
      { venueId },
    )
  ).map((row) => ({ instrumentId: Number(row.INSTRUMENT_ID), symbol: row.SYMBOL, name: row.NAME, stepRules: JSON.parse(row.PRICE_STEP_RULES), bars: [] }));
  const stockById = new Map(stocks.map((stock) => [stock.instrumentId, stock]));
  const bars = await rows(
    `SELECT instrument_id, session_id, open_price, high_price, low_price, close_price, lower_limit, upper_limit FROM bns_market_daily_bar
      WHERE dataset_id = :datasetId AND open_price IS NOT NULL AND close_price IS NOT NULL ORDER BY revision_no`,
    { datasetId },
  );
  for (const row of bars) {
    const day = byId.get(row.SESSION_ID);
    if (!day) continue;
    stockById.get(Number(row.INSTRUMENT_ID)).bars[day.index] = {
      open: toSen(row.OPEN_PRICE), high: toSen(row.HIGH_PRICE), low: toSen(row.LOW_PRICE), close: toSen(row.CLOSE_PRICE), lower: toSen(row.LOWER_LIMIT), upper: toSen(row.UPPER_LIMIT),
    };
  }
  return { days: [...byId.values()], stocks, stockById, bySymbol: new Map(stocks.map((stock) => [stock.symbol, stock])) };
}

const openLength = (day) => day.phases.reduce((sum, [from, to]) => sum + to - from, 0);
const matchingAt = (day, time) => day.phases.some(([from, to]) => from <= time && time < to);

/** The moment when `part` (0 to 1) of the day's trading hours has passed, without the lunch break. */
function timeAt(day, part) {
  let left = part * openLength(day);
  for (const [from, to] of day.phases) {
    if (left < to - from) return from + left;
    left -= to - from;
  }
  return day.phases.at(-1)[1] - MINUTE;
}

const partAt = (day, time) => day.phases.reduce((sum, [from, to]) => sum + Math.min(Math.max(time - from, 0), to - from), 0) / openLength(day);

/** Everything one customer needs: their own clock in the past, the API's services and the worker's jobs for their account only. */
function createCustomer(ctx, person) {
  const clock = createFixedClock(iso(wib(person.start, 7 * 60)));
  return {
    ...ctx, person, clock, style: { ...STYLES[person.style], ...(person.activity && { activity: person.activity }) },
    services: createServices({ config: ctx.config, db: ctx.db, clock, logger: ctx.logger, scanner: null, mailer: null }),
    orders: 0, refused: 0, open: new Map(), queued: [], dueDays: new Set(), toppedUp: '', settleMinute: 0,
  };
}

async function openAccount(c) {
  const { db, person, services, clock } = c;
  const one = async (sql, binds) => db.withConnection(async (connection) => (await connection.execute(sql, binds)).rows[0]);
  if (!person.seeded) {
    const joined = wib(person.start, 8 * 60 + draw('joined', person.username) * 12 * 60);
    moveTo(clock, joined);
    c.userId = await db.withTransaction(async (connection) => {
      const id = await authRepository.createUser(connection, { username: person.username, email: `${person.name.toLowerCase()}.sim@example.com`, passwordHash: null, role: 'CUSTOMER', now: iso(joined) });
      await connection.execute(`UPDATE bns_app_users SET created_at = TO_TIMESTAMP(:joined, '${TS}'), email_verified_at = TO_TIMESTAMP(:joined, '${TS}') WHERE user_id = :id`, { joined: iso(joined), id });
      return id;
    });
    const user = { userId: c.userId, userRole: 'CUSTOMER' };
    clock.advance(4 * MINUTE);
    await services.onboarding.recordAssessment({ ...user, questionnaireVersion: QUESTIONNAIRE_VERSION, answers: Object.fromEntries([...c.style.answers].map((code, i) => [`q${i + 1}`, code])) });
    clock.advance(2 * MINUTE);
    const label = `Akun Simulasi ${person.name}`;
    if (person.start < TERMS_FROM) {
      await db.withTransaction((connection) => services.accounts.openAccountIn(connection, { userId: c.userId, label, now: clock.now() }));
    } else {
      await acceptTerms(c);
      await services.onboarding.submitApplication({ ...user, idempotencyKey: keyOf(person.username, 'apply'), accountLabel: label });
    }
  }
  const row = await one(
    `SELECT u.user_id, a.account_id, r.paper_run_id, p.settlement_local_minute FROM bns_app_users u
       JOIN bns_investment_account a ON a.user_id = u.user_id
       JOIN bns_paper_run r ON r.account_id = a.account_id AND r.status = 'ACTIVE'
       JOIN bns_simulation_policy p ON p.simulation_policy_id = r.simulation_policy_id
      WHERE u.username = :username`,
    { username: person.username },
  );
  Object.assign(c, { userId: Number(row.USER_ID), accountId: Number(row.ACCOUNT_ID), paperRunId: Number(row.PAPER_RUN_ID), settleMinute: Number(row.SETTLEMENT_LOCAL_MINUTE) });
  const jobs = createWorkerJobs({ config: c.config, db, clock, logger: c.logger, onlyAccountId: c.accountId, scanner: null, mailer: null });
  c.jobs = Object.fromEntries(jobs.map((job) => [job.name, job]));
}

async function acceptTerms(c) {
  const terms = (await c.services.consent.listMyConsents(c.userId)).find((policy) => policy.purposeCode === 'TERMS_ACCEPTANCE');
  await c.services.consent.recordDecision({ userId: c.userId, purposeCode: 'TERMS_ACCEPTANCE', version: terms.version, action: 'ACCEPT' });
}

async function makeWatchlists(c, day) {
  const names = ['Pantauan harian', 'Calon beli', 'Jangka panjang', 'Tunggu harga turun'];
  const count = 1 + Math.floor(draw('watchlists', c.person.username) * 3);
  const listed = c.world.stocks.filter((stock) => stock.bars[day.index]);
  for (let n = 0; n < count; n += 1) {
    const list = await allowRefusal(() => c.services.watchlists.createWatchlist({ userId: c.userId, name: names[(n + c.userId) % names.length] }));
    if (!list) continue;
    const members = n === 0 ? listed.filter((stock) => c.person.likes.includes(stock.symbol)) : listed.filter((stock) => draw('watch', c.person.username, n, stock.symbol) < 0.3);
    for (const stock of members) await c.services.watchlists.addItem({ userId: c.userId, watchlistId: list.watchlistId, instrumentId: stock.instrumentId });
    await c.db.withTransaction(async (connection) => {
      const binds = { at: iso(c.clock.now().getTime() + n * 9 * MINUTE), id: list.watchlistId };
      await connection.execute(`UPDATE bns_watchlist SET created_at = TO_TIMESTAMP(:at, '${TS}') WHERE watchlist_id = :id`, binds);
      await connection.execute(`UPDATE bns_watchlist_item SET created_at = TO_TIMESTAMP(:at, '${TS}') WHERE watchlist_id = :id`, binds);
    });
  }
}

/** One trading day of one customer. */
async function replayDay(c, day) {
  const { person, style, clock, services, jobs, world, db } = c;
  const { username } = person;
  const luck = (...parts) => draw('seed:history', username, day.date, ...parts);
  const agenda = [];
  const at = (time, run) => agenda.push({ time, run });
  const now = () => clock.now().getTime();
  const isLast = day.index === world.days.length - 1;

  /** The stock's price now; written as a quote, because orders only fill from a quote at most 15 seconds old. */
  const priceNow = (stock) => {
    const bar = stock.bars[day.index];
    const last = priceAt({ symbol: stock.symbol, date: day.date, bar, stepRules: stock.stepRules, part: partAt(day, now()) });
    const { bidMinor, askMinor } = bidAsk({ priceMinor: last, stepRules: stock.stepRules, lowerMinor: bar.lower });
    return { last, bid: bidMinor, ask: askMinor };
  };
  const writeQuote = (stock, price) =>
    db.withTransaction((connection) =>
      connection.execute(
        `INSERT INTO bns_market_quote (dataset_id, instrument_id, source_event_key, observed_at, received_at, last_price, bid_price, ask_price, trading_status)
         VALUES (:datasetId, :instrumentId, :key, TO_TIMESTAMP(:at, '${TS}'), TO_TIMESTAMP(:at, '${TS}'), :last, :bid, :ask, 'TRADING')`,
        { datasetId: c.config.market.datasetId, instrumentId: stock.instrumentId, key: `replay:${username}:${stock.symbol}:${now()}`, at: iso(now()), last: Number(price.last) / 100, bid: Number(price.bid) / 100, ask: Number(price.ask) / 100 },
      ),
    );

  /** Forgets the orders that are finished and learns the version of the others. */
  const refresh = async () => {
    const rows = await db.withConnection(async (connection) =>
      (await connection.execute(`SELECT order_id, version FROM bns_trade_order WHERE account_id = :id AND status IN ('PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED')`, { id: c.accountId })).rows);
    const versions = new Map(rows.map((row) => [Number(row.ORDER_ID), Number(row.VERSION)]));
    for (const [orderId, order] of c.open) {
      if (versions.has(orderId)) order.version = versions.get(orderId);
      else c.open.delete(orderId);
    }
  };

  /** Offers an order a few prices in a row; the simulated market takes 10 to 200 lots of one order per price. */
  const tryFill = (order, time, quotes) => at(time, async () => {
    for (let n = 0; n < quotes && c.open.has(order.orderId) && matchingAt(day, now()); n += 1) {
      const price = priceNow(order.stock);
      if (order.side === 'BUY' ? price.ask > order.limit : price.bid < order.limit) return;
      await writeQuote(order.stock, price);
      const { fills } = await jobs.matching.run();
      if (fills) {
        c.dueDays.add(day.index + 2);
        await refresh();
      }
      clock.advance(5_000);
    }
  });
  const follow = (order, from) => {
    tryFill(order, from + 2_000, 8);
    const { highAt, lowAt } = turningPoints(order.stock.symbol, day.date);
    for (const later of [timeAt(day, order.side === 'BUY' ? lowAt : highAt), timeAt(day, 0.97)]) if (later > from + MINUTE) tryFill(order, later, 6);
  };

  const place = async ({ stock, side, quantity, limit, patient }) => {
    const n = (c.orders += 1);
    const answer = await allowRefusal(() =>
      services.trading.placeOrder({ userId: c.userId, idempotencyKey: keyOf(username, 'order', n), order: { accountId: c.accountId, paperRunId: c.paperRunId, instrumentId: stock.instrumentId, side, quantity, limitPrice: minorToMoney(limit) } }));
    if (!answer) return void (c.refused += 1);
    const order = { orderId: answer.body.orderId, stock, side, limit };
    if (answer.body.status === 'QUEUED') return void c.queued.push(order);
    c.open.set(order.orderId, order);
    if (luck('lost', n) < 0.006) return; // never accepted by the market: rejected when the day ends
    clock.advance(1_500 + Math.floor(luck('ack', n) * 3_500));
    await jobs.acknowledge.run();
    follow(order, now());
    const cancelAt = now() + (8 + luck('cancel-at', n) * 150) * MINUTE;
    if (patient && cancelAt < day.closes && luck('cancel', n) < style.cancel) {
      at(cancelAt, async () => {
        await refresh();
        if (!c.open.has(order.orderId)) return;
        await allowRefusal(() => services.trading.cancelOrder({ userId: c.userId, orderId: order.orderId, idempotencyKey: keyOf(username, 'cancel', n), expectedVersion: order.version }));
        c.open.delete(order.orderId);
      });
    }
  };

  const freeCash = async () => moneyToMinor((await services.accounts.getCash({ userId: c.userId, accountId: c.accountId, paperRunId: c.paperRunId })).buyingPower);
  const holdings = async () =>
    (
      await db.withConnection((connection) =>
        connection.execute(
          `SELECT p.instrument_id, p.total_quantity, p.cost_basis,
                  p.settled_quantity - (SELECT NVL(SUM(r.reserved_quantity), 0) FROM bns_order_reservation r WHERE r.position_id = p.position_id AND r.status = 'ACTIVE') AS free_quantity
             FROM bns_position p WHERE p.paper_run_id = :runId AND p.total_quantity > 0`,
          { runId: c.paperRunId },
        ))
    ).rows.map((row) => ({ stock: world.stockById.get(Number(row.INSTRUMENT_ID)), total: Number(row.TOTAL_QUANTITY), free: Number(row.FREE_QUANTITY), cost: Number(row.COST_BASIS) }));

  /** A limit price near the market, or clearly away from it for a patient order; always inside the day's limits. */
  const limitFor = (stock, side, { last, bid, ask }, patient, ...label) => {
    const bar = stock.bars[day.index];
    const away = 0.006 + 0.03 * luck('away', ...label);
    const tick = tickFor(last, stock.stepRules);
    const steps = BigInt(Math.floor(luck('steps', ...label) * 3));
    let price = side === 'BUY' ? ask + steps * tick : bid - steps * tick;
    if (patient) price = BigInt(Math.round(Number(last) * (side === 'BUY' ? 1 - away : 1 + away)));
    price = onStep(price, stock.stepRules);
    return price < bar.lower ? bar.lower : price > bar.upper ? bar.upper : price;
  };

  /** Looks at the portfolio and decides what to sell and buy, a few minutes apart. */
  const decide = async () => {
    const plans = [];
    const held = await holdings();
    for (const { stock, total, free, cost } of held) {
      if (!stock.bars[day.index] || free < LOT) continue;
      const price = priceNow(stock);
      const result = Number(price.last) / 100 / (cost / total) - 1;
      if (result < style.gain && result > -style.loss && luck('trim', stock.symbol) >= style.trim) continue;
      const half = Math.floor(free / 2 / LOT) * LOT;
      const patient = result > 0 && luck('patient', stock.symbol) < style.patient;
      plans.push({ stock, side: 'SELL', quantity: half >= LOT && luck('half', stock.symbol) < 0.35 ? half : free, limit: limitFor(stock, 'SELL', price, patient, stock.symbol), patient });
    }
    let cash = Number(await freeCash()) / 100;
    const buys = plans.length && luck('only-sell') < 0.4 ? 0 : 1 + Math.floor(luck('buys') * style.buys);
    const known = new Set(held.map((position) => position.stock.symbol));
    for (let n = 0; n < buys; n += 1) {
      const liked = luck('liked', n) < 0.8;
      const stock = liked ? world.bySymbol.get(pick(person.likes, luck('stock', n))) : pick(world.stocks, luck('stock', n));
      if (!stock.bars[day.index] || (known.size >= style.holdings && !known.has(stock.symbol)) || plans.some((plan) => plan.stock === stock)) continue;
      const price = priceNow(stock);
      const patient = luck('patient-buy', n) < style.patient;
      const limit = limitFor(stock, 'BUY', price, patient, 'buy', n);
      const amount = cash * (style.part[0] + (style.part[1] - style.part[0]) * luck('part', n));
      let lots = Math.min(900, Math.floor(amount / ((Number(limit) / 100) * LOT * 1.002)));
      if (person.style === 'BEGINNER' && luck('mistake', n) < 0.06) lots = Math.ceil((cash / (Number(limit) / 100) / LOT) * 1.5); // more than they have: refused
      if (lots < 1) continue;
      plans.push({ stock, side: 'BUY', quantity: lots * LOT, limit, patient });
      known.add(stock.symbol);
      cash -= (lots * LOT * Number(limit)) / 100;
    }
    plans.forEach((plan, n) => at(now() + n * (40 + 200 * luck('pause', n)) * 1000, () => (now() < day.closes - 10 * MINUTE ? place(plan) : undefined)));
  };

  const transfer = (direction, amount, label) =>
    allowRefusal(() => services.transfers.createTransfer({ userId: c.userId, accountId: c.accountId, paperRunId: c.paperRunId, direction, amount: `${amount}.00`, idempotencyKey: keyOf(username, label, day.date) }));

  if (c.dueDays.delete(day.index)) at(wib(day.date, c.settleMinute) + 5_000 + luck('settled') * 40_000, () => jobs.settlement.run());
  if (c.queued.length) {
    const waiting = c.queued.splice(0);
    at(wib(day.date, 8 * 60 + 45) + 3_000 + luck('activated') * 4_000, async () => {
      for (const order of waiting) c.open.set(order.orderId, order);
      await jobs.activate_queued.run();
      clock.advance(5_000);
      await jobs.acknowledge.run();
      await refresh();
      for (const order of waiting) if (c.open.has(order.orderId)) follow(order, day.phases[0][0]);
    });
  }
  if (!person.seeded && person.start < TERMS_FROM && day.date >= TERMS_FROM && !c.acceptedTerms && !(person.stop < TERMS_FROM)) {
    c.acceptedTerms = true;
    at(wib(day.date, 7 * 60 + luck('terms') * 90), () => acceptTerms(c));
  }

  const resetSoon = person.reset && day.date <= person.reset && Date.parse(person.reset) - Date.parse(day.date) < 9 * DAY;
  if (!resetSoon && !(person.stop < day.date)) {
    if (luck('active') < style.activity) at(timeAt(day, 0.01 + 0.9 * luck('moment') ** 1.3), decide);
    // Pay day: the first trading day from the 25th on.
    const month = day.date.slice(0, 7);
    if (person.topUp && Number(day.date.slice(8)) >= 25 && c.toppedUp !== month) {
      c.toppedUp = month;
      if (luck('top-up') < 0.85) at(wib(day.date, 12 * 60 + luck('top-up-at') * 90), () => transfer('TOP_UP', person.topUp * (luck('bonus') < 0.12 ? 3 : 1) * 1_000_000, 'top-up'));
    }
    if (luck('withdraw') < 0.004) {
      at(wib(day.date, 16 * 60 + 30 + luck('withdraw-at') * 180), async () => {
        const cash = Number(await freeCash()) / 100;
        const amount = luck('withdraw-too-much') < 0.25 ? Math.ceil(cash / 1_000_000 + 5) * 1_000_000 : Math.floor((cash * 0.25) / 500_000) * 500_000;
        if (amount > 0) await transfer('WITHDRAW', amount, 'withdraw');
      });
    }
    if (luck('evening') < (isLast ? 0.45 : style.evening * Math.min(1, style.activity * 2)) || (isLast && username === 'sim.budi')) {
      at(wib(day.date, 17 * 60 + 30 + luck('evening-at') * 270), async () => {
        const stock = world.bySymbol.get(pick(person.likes, luck('evening-stock')));
        if (!stock.bars[day.index]) return;
        const limit = limitFor(stock, 'BUY', priceNow(stock), luck('evening-patient') < 0.5, 'evening');
        const lots = Math.min(300, Math.floor(((Number(await freeCash()) / 100) * style.part[0]) / ((Number(limit) / 100) * LOT * 1.002)));
        if (lots >= 1) await place({ stock, side: 'BUY', quantity: lots * LOT, limit, patient: false });
      });
    }
  }
  if (person.reset === day.date) {
    at(wib(day.date, 19 * 60 + 12), async () => {
      const { body } = await services.accounts.resetRun({ userId: c.userId, accountId: c.accountId, idempotencyKey: keyOf(username, 'reset'), expectedPaperRunId: c.paperRunId });
      c.paperRunId = body.paperRunId;
    });
  }
  at(day.closes + 3_000 + luck('expired') * 9_000, async () => {
    if (c.open.size) await jobs.expire_orders.run();
    c.open.clear();
  });
  await runAgenda(agenda, clock);
}

async function replayCustomer(c) {
  await openAccount(c);
  const first = c.world.days.find((day) => day.date > c.person.start || (c.person.seeded && day.date === c.person.start));
  moveTo(c.clock, wib(first.date, 7 * 60 + 20));
  await makeWatchlists(c, first);
  if (c.person.seeded) {
    // The template gave these customers only a little cash: start their longer history with a proper top-up.
    await c.services.transfers.createTransfer({ userId: c.userId, accountId: c.accountId, paperRunId: c.paperRunId, direction: 'TOP_UP', amount: '90000000.00', idempotencyKey: keyOf(c.person.username, 'first-top-up') });
  }
  for (const day of c.world.days.slice(first.index)) await replayDay(c, day);
  c.step(`  ${c.person.username}: ${c.orders - c.refused} orders since ${c.person.start}`);
}

const percent = (value) => `${value < 0 ? 'turun' : 'naik'} ${Math.abs(value * 100).toFixed(1).replace('.', ',')}%`;
const plain = (sen) => `Rp${(Number(sen) / 100).toLocaleString('id-ID')}`;

/** True numbers about one stock on one day, for the posts. */
function factsOf(stock, index) {
  const bars = stock.bars.slice(Math.max(0, index - 20), index + 1).filter(Boolean);
  const change = Number(bars.at(-1).close) / Number(bars[0].close) - 1;
  const by = (field, choose) => plain(bars.reduce((best, bar) => (choose(bar[field], best) ? bar[field] : best), bars[0][field]));
  return { sym: stock.symbol, name: stock.name, price: plain(bars.at(-1).close), month: percent(change), up: change >= 0, high: by('high', (a, b) => a > b), low: by('low', (a, b) => a < b) };
}

/** Profiles, follows, posts, replies, reactions, reports, moderation and support cases, in one time line. */
async function replayPeople(ctx, customers) {
  const { db, world } = ctx;
  const clock = createFixedClock(iso(wib(world.days[0].date, 0)));
  const services = createServices({ config: ctx.config, db, clock, logger: ctx.logger, scanner: null, mailer: null });
  const rows = (sql, binds = {}) => db.withConnection(async (connection) => (await connection.execute(sql, binds)).rows);
  const luck = (...parts) => draw('seed:people', ...parts);
  const agenda = [];
  const at = (time, run) => agenda.push({ time, run });
  const end = Date.now() - HOUR;
  const staffId = async (username) => Number((await rows('SELECT user_id FROM bns_app_users WHERE username = :username', { username }))[0].USER_ID);
  const moderator = { userId: await staffId('sim.moderator'), roles: ['MODERATOR'] };
  const agent = { userId: await staffId('sim.support'), roles: ['SUPPORT'] };

  await db.withTransaction(async (connection) => {
    for (const [slug, name, description] of TOPICS) {
      await connection.execute(
        `INSERT INTO bns_community_topic (slug, name, description, status)
         SELECT :slug, :name, :description, 'ACTIVE' FROM dual WHERE NOT EXISTS (SELECT 1 FROM bns_community_topic WHERE slug = :slug)`,
        { slug, name, description },
      );
    }
  });

  // --- profiles and follows
  const writers = customers.filter((c) => c.person.bio).map((c) => ({
    userId: c.userId, role: 'CUSTOMER', person: c.person, handle: `${c.person.name.toLowerCase()}_sim`,
    since: wib(c.person.start, 0) + (1 + 12 * luck('profile', c.person.username)) * DAY,
  }));
  const me = ({ userId, role }) => ({ userId, role });
  for (const writer of writers) {
    if (!writer.person.seeded) {
      at(writer.since, () => services.community.saveMyProfile({ ...me(writer), handle: writer.handle, displayName: `${writer.person.name} (SIM)`, bio: writer.person.bio, coverCode: null }));
    }
    for (const other of writers) {
      const time = Math.max(writer.since, other.since) + (0.1 + 60 * luck('follow-at', writer.handle, other.handle)) * DAY;
      if (other !== writer && time < end && luck('follow', writer.handle, other.handle) < 0.22) at(time, () => allowRefusal(() => services.community.follow({ ...me(writer), handle: other.handle })));
    }
  }

  // --- posts, more of them in the later months
  const used = new Map();
  const lastDayBefore = (time) => world.days.findLast((day) => day.closes < time);
  const others = (time, author) => writers.filter((writer) => writer !== author && writer.since < time && !(wib(writer.person.stop ?? '2099-01-01', 0) < time));
  const talk = (postId, author, time, label, replies) => {
    for (const reader of others(time, author)) {
      const later = time + (0.1 + 70 * luck('read', label, reader.handle) ** 2) * HOUR;
      if (later > end) continue;
      if (luck('react', label, reader.handle) < 0.3) at(later, () => allowRefusal(() => services.community.react({ ...me(reader), postId, reactionType: luck('useful', label, reader.handle) < 0.4 ? 'USEFUL' : 'LIKE' })));
      if (replies.length && luck('reply', label, reader.handle) < 0.11) {
        const text = replies.splice(Math.floor(luck('text', label, reader.handle) * replies.length), 1)[0];
        at(later + 3 * MINUTE, () => allowRefusal(() => services.community.reply({ ...me(reader), postId, content: { body: text, conflictDisclosure: 'Tidak ada kepentingan khusus.' } })));
      }
    }
  };
  const count = 78;
  for (let n = 0; n < count; n += 1) {
    const start = wib(world.days[8].date, 0);
    const day = start + (end - DAY - start) * ((n + luck('gap', n)) / count) ** 0.75;
    const time = Math.floor(day / DAY) * DAY + (0.5 + 14.5 * luck('hour', n)) * HOUR; // 07:30 to 22:00 in Jakarta
    const candidates = others(time, null);
    if (!candidates.length) continue;
    const author = pick(candidates, luck('author', n));
    const beginner = author.person.style === 'BEGINNER';
    const market = lastDayBefore(time);
    const stock = pick(author.person.likes.map((symbol) => world.bySymbol.get(symbol)).filter((s) => s.bars[market.index] && s.bars[market.index - 20]), luck('about', n));
    const kinds = beginner ? ['ASK'] : luck('kind', n) < 0.55 ? ['STOCK'] : ['LEARN', 'DIARY'];
    const post = POSTS.filter((p) => kinds.includes(p.kind) && (p.kind !== 'STOCK' || stock))
      .sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0) || luck('choose', n, POSTS.indexOf(a)) - luck('choose', n, POSTS.indexOf(b)))[0];
    if (!post) continue;
    used.set(post, (used.get(post) ?? 0) + 1);
    at(time, async () => {
      const about = post.about ? stock : null;
      const [owned] = about
        ? await rows(`SELECT 1 AS x FROM bns_trade_order o JOIN bns_investment_account a ON a.account_id = o.account_id JOIN bns_execution_fill f ON f.order_id = o.order_id
                       WHERE a.user_id = :userId AND o.instrument_id = :id AND f.executed_at < TO_TIMESTAMP(:at, '${TS}') AND ROWNUM = 1`, { userId: author.userId, id: about.instrumentId, at: iso(time) })
        : [];
      const conflictDisclosure = !about ? 'Tidak ada kepentingan khusus.' : owned ? `Saya pernah bertransaksi ${about.symbol} di akun simulasi.` : `Saya belum pernah bertransaksi ${about.symbol}.`;
      const { postId } = await services.community.createPost({ ...me(author), content: { ...post.make(about && factsOf(about, market.index)), conflictDisclosure }, topics: post.topics, symbols: about ? [about.symbol] : [] });
      talk(postId, author, time, `post${n}`, [...REPLIES[post.answer ?? post.kind]]);
    });
  }

  // --- posts that break the rules: decided ones over the year, open ones in the last days
  BAD_POSTS.forEach((bad, n) => {
    const time = bad.decision ? wib('2026-05-06', 20 * 60) + n * 63 * DAY : end - (30 + 17 * n) * HOUR;
    const [author, reporter] = [pick(others(time, null), luck('bad', n)), pick(others(time, null), luck('reporter', n))];
    at(time, async () => {
      const { postId } = await services.community.createPost({ ...me(author), content: { title: bad.title, body: bad.body, conflictDisclosure: 'Tidak ada kepentingan khusus.' }, topics: [], symbols: bad.symbols });
      if (bad.report && reporter !== author) at(time + 50 * MINUTE, () => services.moderation.report({ ...me(reporter), postId, revisionNo: 1, reasonCode: bad.report, detail: 'Mohon diperiksa.' }));
      if (bad.decision) {
        at(time + 5 * HOUR, async () => {
          const [revision] = await rows('SELECT post_revision_id FROM bns_post_revision WHERE post_id = :postId', { postId });
          await services.moderation.decide({ staff: moderator, postRevisionId: Number(revision.POST_REVISION_ID), action: bad.decision, reason: bad.reason });
        });
      }
    });
  });

  // --- support: each template a few times; the newest cases are still open
  const ours = `a.user_id IN (${customers.map((c) => c.userId).join(', ')})`;
  const real = {
    PARTIAL: `SELECT o.order_id AS id, a.user_id, TO_CHAR(o.expires_at, '${TS}') AS at FROM bns_trade_order o JOIN bns_investment_account a ON a.account_id = o.account_id WHERE ${ours} AND o.status = 'EXPIRED' AND EXISTS (SELECT 1 FROM bns_execution_fill f WHERE f.order_id = o.order_id) ORDER BY o.submitted_at`,
    BOUGHT: `SELECT o.order_id AS id, a.user_id, TO_CHAR(o.submitted_at, '${TS}') AS at FROM bns_trade_order o JOIN bns_investment_account a ON a.account_id = o.account_id WHERE ${ours} AND o.status = 'FILLED' AND o.side = 'BUY' ORDER BY o.submitted_at`,
    BETTER: `SELECT o.order_id AS id, a.user_id, TO_CHAR(o.submitted_at, '${TS}') AS at FROM bns_trade_order o JOIN bns_investment_account a ON a.account_id = o.account_id WHERE ${ours} AND o.status = 'FILLED' AND o.side = 'BUY' AND EXISTS (SELECT 1 FROM bns_execution_fill f WHERE f.order_id = o.order_id AND f.price < o.limit_price) ORDER BY o.submitted_at`,
    TRANSFER: `SELECT t.paper_transfer_id AS id, a.user_id, TO_CHAR(t.completed_at, '${TS}') AS at FROM bns_paper_transfer t JOIN bns_paper_cash_account k ON k.cash_account_id = t.cash_account_id JOIN bns_paper_run r ON r.paper_run_id = k.paper_run_id JOIN bns_investment_account a ON a.account_id = r.account_id WHERE ${ours} AND t.direction = 'TOP_UP' AND t.status = 'COMPLETED' ORDER BY t.completed_at`,
  };
  const cases = 27;
  for (let n = 0; n < cases; n += 1) {
    const template = CASES[n % CASES.length];
    const part = (n + luck('case', n)) / cases;
    let subject = null;
    let time = wib('2025-03-03', 0) + (end - wib('2025-03-03', 0)) * part;
    if (template.about) {
      const list = await rows(real[template.about]);
      subject = list[Math.min(list.length - 1, Math.floor(part * list.length))];
      if (!subject) continue;
      time = Date.parse(subject.AT) + 35 * MINUTE;
    }
    const active = customers.filter((c) => wib(c.person.start, 0) + 3 * DAY < time);
    const customer = subject ? customers.find((c) => c.userId === Number(subject.USER_ID)) : pick(active, luck('customer', n));
    const user = { userId: customer.userId, role: 'CUSTOMER' };
    const state = n < cases - 4 ? 'DONE' : n < cases - 2 ? 'ANSWERED' : 'WAITING';
    if (state !== 'DONE') time = Math.max(time, end - (cases - n) * 9 * HOUR);
    // The message table records the moment of writing, so it is set to the replayed time.
    const dated = async (caseId) => db.withTransaction((connection) =>
      connection.execute(`UPDATE bns_support_message SET created_at = TO_TIMESTAMP(:at, '${TS}') WHERE case_id = :caseId AND created_at > SYS_EXTRACT_UTC(SYSTIMESTAMP) - INTERVAL '10' SECOND AND support_message_id = (SELECT MAX(support_message_id) FROM bns_support_message WHERE case_id = :caseId)`, { at: iso(clock.now().getTime()), caseId }));
    at(time, async () => {
      const opened = await services.support.openCase({ ...user, subject: template.subject, category: template.category, message: template.message, orderId: template.about && template.about !== 'TRANSFER' ? Number(subject.ID) : undefined, paperTransferId: template.about === 'TRANSFER' ? Number(subject.ID) : undefined });
      const { caseId } = opened;
      await dated(caseId);
      if (state === 'WAITING') return;
      let next = time + (0.4 + 5 * luck('answer', n)) * HOUR;
      at(next, async () => {
        await services.support.assignToMe({ staff: agent, caseId });
        clock.advance(6 * MINUTE);
        await services.support.replyAsStaff({ staff: agent, caseId, body: template.reply, visibility: 'CUSTOMER' });
        await dated(caseId);
      });
      if (state === 'ANSWERED') return;
      if (template.thanks) at((next += 3 * HOUR), async () => { await services.support.replyAsCustomer({ ...user, caseId, body: template.thanks }); await dated(caseId); });
      at(next + 2 * HOUR, async () => { await services.support.resolve({ staff: agent, caseId, note: template.note }); await dated(caseId); });
    });
  }
  await runAgenda(agenda, clock);
}

/**
 * What the worker does with the events of all this: notifications, trade confirmations and monthly
 * statements, each at its own time. One group of events per account, side by side.
 */
async function deliver(ctx, customers) {
  const { db, config, logger } = ctx;
  const pending = await db.withConnection(async (connection) =>
    (await connection.execute(
      `SELECT outbox_event_id, aggregate_type, aggregate_key, event_type, dedupe_key, payload, TO_CHAR(available_at, '${TS}') AS at
         FROM bns_outbox_event WHERE status = 'PENDING' ORDER BY available_at, outbox_event_id`)).rows);
  const groups = new Map(customers.map((c) => [c.accountId, { customer: c, events: [] }]));
  groups.set('others', { customer: null, events: [] });
  for (const row of pending) {
    const payload = JSON.parse(row.PAYLOAD);
    (groups.get(payload.accountId) ?? groups.get('others')).events.push({
      time: Date.parse(row.AT), event: { outboxEventId: Number(row.OUTBOX_EVENT_ID), aggregateType: row.AGGREGATE_TYPE, aggregateKey: row.AGGREGATE_KEY, eventType: row.EVENT_TYPE, dedupeKey: row.DEDUPE_KEY, payload },
    });
  }
  const storage = createFileStorage({ root: config.storage.root });
  await inParallel([...groups.values()], WIDTH, async ({ customer, events }) => {
    const clock = createFixedClock('2025-01-01T00:00:00.000Z');
    let wanted = null;
    // Each group makes its own documents, so the times of two customers never mix.
    const repository = { ...documentsRepository, lockNextPending(connection) { return this.findDocument(connection, wanted); } };
    const documents = createDocumentsService({ db, repository, outboxRepository, storage, clock, logger });
    const handlers = createOutboxHandlers({ db, clock, documents });
    const done = [];
    const finish = (outboxEventId) => done.push({ id: outboxEventId, at: iso(clock.now().getTime()) });
    const makeDocument = async (documentId) => {
      wanted = documentId;
      clock.advance(3_000);
      const { generated } = await documents.generateNext();
      if (!generated) throw new Error(`Document ${documentId} could not be made.`);
      const [row] = await db.withConnection(async (connection) => (await connection.execute(`SELECT outbox_event_id, payload FROM bns_outbox_event WHERE dedupe_key = :key`, { key: `document.ready:${documentId}` })).rows);
      clock.advance(2_000);
      await handlers['document.ready']({ eventType: 'document.ready', dedupeKey: `document.ready:${documentId}`, payload: JSON.parse(row.PAYLOAD) });
      finish(Number(row.OUTBOX_EVENT_ID));
    };
    const agenda = events.map(({ time, event }) => ({
      time: time + 2_000,
      run: async () => {
        const result = await handlers[event.eventType]?.(event);
        finish(event.outboxEventId);
        if (result?.confirmation?.requested) await makeDocument(result.confirmation.documentId);
      },
    }));
    if (customer) {
      // Monthly statements: the last months, more for those who keep records.
      const months = customer.person.seeded ? 8 : { INVESTOR: 6, BIG: 6, SWING: 3 }[customer.person.style] ?? 1;
      for (let back = 1; back <= months; back += 1) {
        const first = new Date(Date.UTC(2026, 12 - back, 1));
        const month = new Date(first.getTime() - DAY).toISOString().slice(0, 7);
        if (`${month}-01` <= customer.person.start || (customer.person.stop && month > customer.person.stop.slice(0, 7))) continue;
        agenda.push({
          time: first.getTime() + (26 + 30 * draw('statement', customer.person.username, month)) * HOUR,
          run: async () => {
            const answer = await allowRefusal(() => documents.requestStatement({ userId: customer.userId, accountId: customer.accountId, month }));
            if (answer?.created) await makeDocument(answer.document.documentId);
          },
        });
      }
    }
    await runAgenda(agenda, clock);
    for (let i = 0; i < done.length; i += 500) {
      await db.withTransaction((connection) =>
        connection.executeMany(
          `UPDATE bns_outbox_event SET status = 'PUBLISHED', attempt_count = 1, claim_version = 1, last_attempt_at = TO_TIMESTAMP(:at, '${TS}'), published_at = TO_TIMESTAMP(:at, '${TS}') WHERE outbox_event_id = :id`,
          done.slice(i, i + 500),
        ));
    }
  });
}

/** Columns that record the moment of writing get the replayed time; old notifications are read. */
async function setRecordedTimes(connection, customers) {
  const users = customers.map((c) => c.userId).join(', ');
  const accounts = customers.map((c) => c.accountId).join(', ');
  const before = "SYS_EXTRACT_UTC(SYSTIMESTAMP) - INTERVAL '2' HOUR";
  await connection.execute(
    `UPDATE bns_investment_account a SET created_at = (SELECT MIN(r.started_at) FROM bns_paper_run r WHERE r.account_id = a.account_id) WHERE account_id IN (${accounts})`);
  await connection.execute(
    `UPDATE bns_paper_transfer t SET created_at = COALESCE(completed_at, failed_at)
      WHERE COALESCE(completed_at, failed_at) < ${before}
        AND cash_account_id IN (SELECT k.cash_account_id FROM bns_paper_cash_account k JOIN bns_paper_run r ON r.paper_run_id = k.paper_run_id WHERE r.account_id IN (${accounts}))`);
  await connection.execute(
    `UPDATE bns_generated_document d SET created_at = (SELECT MIN(e.occurred_at) FROM bns_document_generation_event e WHERE e.generated_document_id = d.generated_document_id)
      WHERE account_id IN (${accounts}) AND EXISTS (SELECT 1 FROM bns_document_generation_event e WHERE e.generated_document_id = d.generated_document_id)`);
  await connection.execute(
    `UPDATE bns_notification n SET created_at = (SELECT e.published_at FROM bns_outbox_event e WHERE e.dedupe_key = n.dedupe_key)
      WHERE user_id IN (${users}) AND EXISTS (SELECT 1 FROM bns_outbox_event e WHERE e.dedupe_key = n.dedupe_key AND e.published_at < ${before})`);
  await connection.execute(
    `UPDATE bns_notification SET read_at = created_at + NUMTODSINTERVAL(5 + MOD(notification_id * 37, 900), 'MINUTE')
      WHERE user_id IN (${users}) AND read_at IS NULL AND created_at < SYS_EXTRACT_UTC(SYSTIMESTAMP) - INTERVAL '5' DAY`);
}

/** A running worker publishes this harmless event within a few ticks. */
async function requireNoWorker(db, tickMs) {
  const key = `seed.history:worker-check:${Date.now()}`;
  await db.withTransaction((connection) =>
    outboxRepository.addEvent(connection, { aggregateType: 'seed', aggregateKey: 'worker-check', eventType: 'seed.worker_check', dedupeKey: key, payload: {}, availableAt: new Date().toISOString() }));
  await sleep(Math.max(6_000, 3 * tickMs));
  const removed = await db.withTransaction((connection) => connection.execute(`DELETE FROM bns_outbox_event WHERE dedupe_key = :key AND status = 'PENDING'`, { key }));
  if (removed.rowsAffected === 0) throw new Error('a worker is running on this database. Stop it first (docker compose -f infra/compose.yml stop worker).');
}

async function main() {
  const base = loadConfig(process.env);
  if (base.bionsEnv !== 'DEV' || base.isProduction) throw new Error('seed:history only runs with BIONS_ENV=DEV and a non-production NODE_ENV.');
  const config = { ...base, email: { ...base.email, enabled: false }, push: { ...base.push, enabled: false }, scanner: null, worker: { ...base.worker, batchSize: 500 }, db: { ...base.db, poolMax: WIDTH + 2 } };
  const passwords = createPasswordService({ cost: config.auth.bcryptCost, minLength: config.auth.passwordMinLength });
  const password = process.env.DEV_DEMO_PASSWORD ?? '';
  passwords.checkPolicy(password);

  // Errors of a job are logged, not thrown: a run with any error must not look like a success.
  const errors = [];
  const logger = { ...createSilentLogger(), error: (entry) => errors.push(JSON.stringify(entry)) };
  const db = await createDatabase(config.db, logger);
  try {
    const world = await db.withConnection((connection) => loadWorld(connection, config.market));
    const missing = CUSTOMERS.flatMap((person) => person.likes).filter((symbol) => !world.bySymbol.get(symbol)?.bars.length);
    if (missing.length) throw new Error(`no price history for ${[...new Set(missing)].join(', ')}. Run "npm run seed:market" first.`);
    const names = CUSTOMERS.filter((person) => !person.seeded).map((person) => `'${person.username}'`).join(', ');
    const [{ N: present, READY: ready }] = await db.withConnection(async (connection) => (await connection.execute(`SELECT COUNT(*) AS n, COUNT(password_hash) AS ready FROM bns_app_users WHERE username IN (${names})`)).rows);
    if (ready > 0) return void console.log('The trading history is already there. Nothing changed.');
    if (present > 0) throw new Error('an earlier run stopped halfway. Restore the backup (docs/runbooks/backup-restore.md), then run this again.');
    await requireNoWorker(db, config.worker.tickMs);

    const started = Date.now();
    const step = (text) => console.log(`[${Math.round((Date.now() - started) / 1000)} s] ${text}`);
    const ctx = { config, db, logger, world, step };
    const customers = CUSTOMERS.map((person) => createCustomer(ctx, person));
    step(`Trading of ${customers.length} customers over ${world.days.length} trading days ...`);
    // Longest history first, so no slow customer is left alone at the end.
    await inParallel([...customers].sort((a, b) => b.style.activity * (b.person.start < '2025-12-01' ? 2 : 1) - a.style.activity * (a.person.start < '2025-12-01' ? 2 : 1)), WIDTH, replayCustomer);
    step('Community and support ...');
    await replayPeople(ctx, customers);
    step('Notifications, confirmations and statements ...');
    await deliver(ctx, customers);
    if (errors.length) throw new Error(`${errors.length} job error(s), the first: ${errors[0]}`);
    // Last: only a complete history can be signed in to, and only then does a second run call it done.
    const passwordHash = await passwords.hash(password);
    await db.withTransaction(async (connection) => {
      await setRecordedTimes(connection, customers);
      await connection.execute(`UPDATE bns_app_users SET password_hash = :passwordHash WHERE username IN (${names})`, { passwordHash });
    });
    step(`Done: ${customers.reduce((sum, c) => sum + c.orders - c.refused, 0)} orders. Now run "npm run check:data" and start the worker again.`);
  } catch (error) {
    if (errors.length) console.error(`Job errors before this: ${errors.slice(0, 3).join(' ')}`);
    throw error;
  } finally {
    await db.close(0);
  }
}

main().catch((error) => {
  console.error(`seed:history failed: ${error.message}`);
  process.exitCode = 1;
});
