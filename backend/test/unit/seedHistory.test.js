/** scripts/seed-history-content.js: prices stay inside the day's bar, and the texts do what the story needs. */
import { BAD_POSTS, CUSTOMERS, POSTS, priceAt, REPLIES, STYLES, turningPoints } from '../../scripts/seed-history-content.js';
import { screenText, shouldHold } from '../../src/modules/moderation/moderation.rules.js';
import { answerProblems } from '../../src/modules/onboarding/onboarding.rules.js';
import { isOnPriceStep } from '../../src/modules/trading/trading.rules.js';

const stepRules = { bands: [{ below: 200, tick: 1 }, { below: 500, tick: 2 }, { below: 2000, tick: 5 }, { below: 5000, tick: 10 }, { tick: 25 }] };

describe('priceAt', () => {
  // The second bar crosses 5000, where the price step changes from 10 to 25.
  const bars = [
    { open: 18900n, high: 20400n, low: 18500n, close: 19800n },
    { open: 499000n, high: 510000n, low: 497000n, close: 502500n },
    { open: 10000n, high: 10000n, low: 10000n, close: 10000n },
  ];

  test.each(bars)('is always a valid price inside the bar and touches its high and low: %o', (bar) => {
    for (const date of ['2025-01-02', '2025-08-13', '2026-12-24']) {
      const at = (part) => priceAt({ symbol: 'BNSA', date, bar, stepRules, part });
      for (let i = 0; i <= 200; i += 1) {
        const price = at(i / 200);
        expect(price >= bar.low && price <= bar.high).toBe(true);
        expect(isOnPriceStep(price, stepRules)).toBe(true);
      }
      const { highAt, lowAt } = turningPoints('BNSA', date);
      expect([at(0), at(highAt), at(lowAt), at(1)]).toEqual([bar.open, bar.high, bar.low, bar.close]);
    }
  });
});

test('every customer has a known style, a unique name and questionnaire answers the API accepts', () => {
  expect(new Set(CUSTOMERS.map((person) => person.username)).size).toBe(CUSTOMERS.length);
  for (const person of CUSTOMERS) expect(STYLES[person.style]).toBeDefined();
  for (const style of Object.values(STYLES)) {
    expect(answerProblems(Object.fromEntries([...style.answers].map((code, i) => [`q${i + 1}`, code])))).toEqual([]);
  }
});

test('ordinary posts and replies are published at once; two of the bad ones wait for a moderator', () => {
  const facts = { sym: 'BNSA', name: 'PT Contoh', price: 'Rp5.000', month: 'naik 6,2%', up: true, high: 'Rp5.200', low: 'Rp4.700' };
  for (const up of [true, false]) for (const post of POSTS) expect(screenText(post.make({ ...facts, up }))).toEqual([]);
  for (const post of POSTS) expect(REPLIES[post.answer ?? post.kind]).toBeDefined();
  for (const body of Object.values(REPLIES).flat()) expect(screenText({ body })).toEqual([]);
  expect(BAD_POSTS.map(({ title, body }) => shouldHold(screenText({ title, body })))).toEqual([true, true, false, false, true]);
});
