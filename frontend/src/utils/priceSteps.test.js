// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isOnPriceStep, normalizePriceSteps, priceStepAt } from './priceSteps.js';

/** The example of the contract (openapi.yaml, schema PriceStepRules). */
const RULES = { bands: [{ below: 200, tick: 1 }, { below: 500, tick: 2 }, { below: 2000, tick: 5 }, { below: 5000, tick: 10 }, { tick: 25 }] };
const steps = normalizePriceSteps(RULES);

describe('price steps', () => {
  it('no rule is null, not a guess', () => {
    expect(normalizePriceSteps(null)).toBeNull();
    expect(normalizePriceSteps(undefined)).toBeNull();
    expect(priceStepAt('5400.00', null)).toBeNull();
    expect(isOnPriceStep('5400.00', null)).toBeNull();
  });
  it.each([['150.00', '1.00'], ['199.99', '1.00'], ['200.00', '2.00'], ['499.00', '2.00'], ['1385.00', '5.00'], ['4999.00', '10.00'], ['5000.00', '25.00'], ['9999999999999.00', '25.00']])('the step at %s is %s (the same cases as the backend)', (price, step) => {
    expect(priceStepAt(price, steps)).toBe(step);
  });
  it.each([['5400.00', true], ['5410.00', false], ['4990.00', true], ['4995.00', false], ['1385.00', true], ['150.50', false]])('%s is on its step: %s', (price, expected) => {
    expect(isOnPriceStep(price, steps)).toBe(expected);
  });
  it.each([
    ['another shape', { tickSize: '5.00' }], ['no band', { bands: [] }], ['a tick of zero', { bands: [{ tick: 0 }] }], ['a text tick', { bands: [{ tick: '25' }] }],
    ['a closed last band', { bands: [{ below: 100, tick: 1 }] }], ['an open middle band', { bands: [{ tick: 1 }, { tick: 2 }] }], ['falling bands', { bands: [{ below: 500, tick: 1 }, { below: 200, tick: 2 }, { tick: 5 }] }],
  ])('%s is refused', (_name, value) => expect(() => normalizePriceSteps(value)).toThrow(TypeError));
});
