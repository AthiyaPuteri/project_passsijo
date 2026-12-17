import { minorToMoney, moneyToMinor } from '../../utils/money.js';

/**
 * Daily price limits around the previous close, in exact integer arithmetic (no floats).
 *
 * ASUMSI: limits are 5% below and 5% above the previous close, widened outward to the price step
 * (lower rounded down, upper rounded up). With a previous close of 5350.00 and a step of 25 this gives
 * 5075.00 and 5625.00, the range shown in the FigCraft prototype. The real rule is NOT DOCUMENTED.
 *
 * @param {string} previousClose canonical money
 * @param {string} tickSize canonical money
 * @returns {{ lowerLimit: string, upperLimit: string }}
 */
export function priceLimitsFor(previousClose, tickSize) {
  const previous = moneyToMinor(previousClose);
  const tick = moneyToMinor(tickSize);
  const lowerRaw = (previous * 95n) / 100n;
  const upperRaw = (previous * 105n + 99n) / 100n;
  const lower = (lowerRaw / tick) * tick;
  const upper = ((upperRaw + tick - 1n) / tick) * tick;
  return { lowerLimit: minorToMoney(lower), upperLimit: minorToMoney(upper) };
}
