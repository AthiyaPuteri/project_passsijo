// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '../services/httpClient.js';
import { setupMockServer } from '../test/mockServer.js';
import { findOrder, orders } from './data/index.js';
import {
  ALLOWED_TRANSITIONS,
  DEFAULT_ORDER_PLANS,
  TERMINAL_STATUSES,
  applyPlan,
  elapsedMs,
  resetOrderSimulation,
  simulateOrder,
  simulatedOrders,
  validatePlan,
} from './orderSimulation.js';

setupMockServer();
const client = createHttpClient({ baseUrl: '/api/v1' });

/** A clock the test moves by hand. */
function clock(start = 1_000_000) {
  let now = start;
  return {
    now: () => now,
    tick: (ms) => {
      now += ms;
    },
    set: (value) => {
      now = value;
    },
  };
}
const thrown = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
};

describe('the transition table', () => {
  it('follows BE guide §9.5: final states go nowhere', () => {
    for (const status of TERMINAL_STATUSES) expect(ALLOWED_TRANSITIONS[status]).toEqual([]);
    expect(ALLOWED_TRANSITIONS.QUEUED).toContain('PENDING_ACK');
    expect(ALLOWED_TRANSITIONS.PENDING_ACK).toContain('WORKING');
    expect(ALLOWED_TRANSITIONS.WORKING).not.toContain('QUEUED');
  });

  it('every default plan is valid and belongs to an order that is not final', () => {
    for (const [id, steps] of Object.entries(DEFAULT_ORDER_PLANS)) {
      expect(() => validatePlan(findOrder(Number(id)), steps)).not.toThrow();
      expect(TERMINAL_STATUSES).not.toContain(findOrder(Number(id)).status);
    }
  });
});

describe('validatePlan', () => {
  const working = findOrder(8); // WORKING, quantity 300
  it.each([
    ['a backward move', [{ afterMs: 1, to: 'QUEUED' }]],
    ['a move out of a final state', [{ afterMs: 1, to: 'FILLED' }, { afterMs: 2, to: 'WORKING' }]],
    ['an unknown status', [{ afterMs: 1, to: 'DONE' }]],
    ['times that do not increase', [{ afterMs: 5, to: 'PARTIALLY_FILLED', filledQuantity: 100 }, { afterMs: 5, to: 'FILLED' }]],
    ['a negative time', [{ afterMs: -1, to: 'FILLED' }]],
    ['a fractional time', [{ afterMs: 1.5, to: 'FILLED' }]],
    ['a quantity above the order', [{ afterMs: 1, to: 'PARTIALLY_FILLED', filledQuantity: 301 }]],
    ['a partial fill of the full quantity', [{ afterMs: 1, to: 'PARTIALLY_FILLED', filledQuantity: 300 }]],
    ['a partial fill of nothing', [{ afterMs: 1, to: 'PARTIALLY_FILLED', filledQuantity: 0 }]],
    ['a FILLED with a smaller quantity', [{ afterMs: 1, to: 'FILLED', filledQuantity: 100 }]],
    [
      'a fill that goes down',
      [
        { afterMs: 1, to: 'PARTIALLY_FILLED', filledQuantity: 200 },
        { afterMs: 2, to: 'PARTIALLY_FILLED', filledQuantity: 100 },
      ],
    ],
  ])('rejects %s', (_label, steps) => {
    expect(thrown(() => validatePlan(working, steps))).toBeInstanceOf(RangeError);
  });

  it('rejects a non-list and any plan for a final order', () => {
    expect(thrown(() => validatePlan(working, 'x'))).toBeInstanceOf(RangeError);
    expect(thrown(() => validatePlan(findOrder(3), [{ afterMs: 1, to: 'CANCELED' }]))).toBeInstanceOf(RangeError);
  });

  it('accepts an empty plan and a legal chain', () => {
    expect(() => validatePlan(working, [])).not.toThrow();
    expect(() =>
      validatePlan(working, [
        { afterMs: 1, to: 'PARTIALLY_FILLED', filledQuantity: 100 },
        { afterMs: 2, to: 'CANCELED' },
      ]),
    ).not.toThrow();
  });

  it('resetOrderSimulation refuses a bad plan and a plan for an unknown order', () => {
    expect(thrown(() => resetOrderSimulation({ plans: { 8: [{ afterMs: 1, to: 'QUEUED' }] } }))).toBeInstanceOf(RangeError);
    expect(thrown(() => resetOrderSimulation({ plans: { 999: [] } }))).toBeInstanceOf(RangeError);
  });
});

describe('applyPlan (pure)', () => {
  const order = findOrder(8);
  const plan = DEFAULT_ORDER_PLANS[8];

  it('does nothing before the first step and moves in order after it', () => {
    expect(applyPlan(order, plan, 4_999)).toEqual(order);
    expect(applyPlan(order, plan, 5_000)).toMatchObject({ status: 'PARTIALLY_FILLED', filledQuantity: 100, version: order.version + 1 });
    expect(applyPlan(order, plan, 10_000)).toMatchObject({ status: 'FILLED', filledQuantity: 300, version: order.version + 2 });
    expect(applyPlan(order, plan, 10 ** 9).version).toBe(order.version + 2);
  });

  it('is deterministic and does not change its input', () => {
    const before = structuredClone(order);
    expect(applyPlan(order, plan, 7_000)).toEqual(applyPlan(order, plan, 7_000));
    expect(order).toEqual(before);
  });

  it('a non-finite time changes nothing', () => {
    expect(applyPlan(order, plan, Number.NaN)).toEqual(order);
  });

  it('a rejection records the reason, a first submission records submittedAt', () => {
    expect(applyPlan(findOrder(9), DEFAULT_ORDER_PLANS[9], 3_000)).toMatchObject({ status: 'REJECTED', terminalReasonCode: 'REJECTED_BY_SIMULATOR' });
    const acked = applyPlan(findOrder(10), DEFAULT_ORDER_PLANS[10], 4_000);
    expect(acked.status).toBe('PENDING_ACK');
    expect(acked.submittedAt).toMatch(/Z$/);
  });
});

describe('the running simulation (controllable clock)', () => {
  it('follows the clock, step by step, for every planned order', () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    expect(elapsedMs()).toBe(0);
    expect(simulateOrder(findOrder(7)).status).toBe('PARTIALLY_FILLED');
    c.tick(3_000);
    expect(simulateOrder(findOrder(9)).status).toBe('REJECTED');
    c.tick(2_000); // 5 s
    expect(simulateOrder(findOrder(8)).status).toBe('PARTIALLY_FILLED');
    expect(simulateOrder(findOrder(10)).status).toBe('PENDING_ACK');
    c.tick(1_000); // 6 s
    expect(simulateOrder(findOrder(7))).toMatchObject({ status: 'FILLED', filledQuantity: 500 });
    c.tick(1_000); // 7 s
    expect(simulateOrder(findOrder(10)).status).toBe('WORKING');
    c.tick(3_000); // 10 s
    expect(simulateOrder(findOrder(8)).status).toBe('FILLED');
  });

  it('orders in a final state never change, however long it runs', () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    c.tick(10 ** 10);
    for (const order of orders.filter((o) => TERMINAL_STATUSES.includes(o.status))) expect(simulateOrder(order)).toEqual(order);
  });

  it('the UNKNOWN order changes only by an explicit plan, never by time', () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    c.tick(10 ** 9);
    expect(simulateOrder(findOrder(11)).status).toBe('UNKNOWN');
    resetOrderSimulation({ now: c.now, plans: { 11: [{ afterMs: 100, to: 'WORKING' }] } });
    expect(simulateOrder(findOrder(11)).status).toBe('UNKNOWN');
    c.tick(100);
    expect(simulateOrder(findOrder(11)).status).toBe('WORKING');
  });

  it('a clock that goes backwards never gives a negative elapsed time', () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    c.set(0);
    expect(elapsedMs()).toBe(0);
  });

  it('restarting resets the progress', () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    c.tick(60_000);
    expect(simulateOrder(findOrder(9)).status).toBe('REJECTED');
    resetOrderSimulation({ now: c.now });
    expect(simulateOrder(findOrder(9)).status).toBe('PENDING_ACK');
  });

  it('the dataset itself is never changed', () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    c.tick(60_000);
    simulatedOrders();
    expect(findOrder(9).status).toBe('PENDING_ACK');
  });

  it('never touches cash, positions or performance', async () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    const read = () => Promise.all(['cash', 'positions', 'performance'].map((p) => client.get(`/accounts/1/${p}`).then((r) => r.data)));
    const before = await read();
    c.tick(60_000);
    expect(await read()).toEqual(before);
  });
});

describe('through the API', () => {
  it('GET /orders and GET /orders/:id show the same progress', async () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    expect((await client.get('/orders/9')).data.status).toBe('PENDING_ACK');
    c.tick(3_000);
    expect((await client.get('/orders/9')).data).toMatchObject({ status: 'REJECTED', version: findOrder(9).version + 1 });
    const list = (await client.get('/orders', { query: { accountId: 1 } })).data.data;
    expect(list.find((o) => o.orderId === 9).status).toBe('REJECTED');
  });

  it('the status filter sees the simulated status', async () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    const filter = async (status) => (await client.get('/orders', { query: { accountId: 1, status } })).data.data.map((o) => o.orderId);
    expect(await filter('PENDING_ACK')).toEqual([9]);
    c.tick(3_000);
    expect(await filter('PENDING_ACK')).toEqual([]);
    expect(await filter('REJECTED')).toEqual([9, 5]);
  });

  it('the version only ever goes up while polling', async () => {
    const c = clock();
    resetOrderSimulation({ now: c.now });
    let last = 0;
    for (let i = 0; i < 12; i += 1) {
      const { data } = await client.get('/orders/8');
      expect(data.version).toBeGreaterThanOrEqual(last);
      last = data.version;
      c.tick(1_000);
    }
    expect(last).toBe(findOrder(8).version + 2);
  });
});
