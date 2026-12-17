import { minorToMoney, moneyToMinor } from './money.js';

/**
 * The price steps ("kelipatan harga") of an instrument, as the contract documents them (backend/docs/openapi.yaml, schema PriceStepRules): bands in whole rupiah, the first band whose `below` is ABOVE the price
 * applies, and the last band has no `below`. Pure and exact (BigInt sen, never a float). The server checks the step again: this only tells the customer sooner.
 */
const isRupiah = (value) => Number.isSafeInteger(value) && value >= 1;
const toMoney = (rupiah) => minorToMoney(BigInt(rupiah) * 100n);

/**
 * @param {unknown} value `priceStepRules` of GET /instruments/{id}
 * @returns {{ below: string | null, tick: string }[] | null} the bands as money; null when the server has no rule
 * @throws {TypeError} when the rule is not the documented shape (a step is never guessed)
 */
export function normalizePriceSteps(value) {
  if (value === null || value === undefined) return null;
  const bands = value.bands;
  if (!Array.isArray(bands) || bands.length === 0) throw new TypeError('Invalid price steps: bands must be a list.');
  let previous = 0;
  return bands.map((band, index) => {
    const last = index === bands.length - 1;
    const below = band?.below;
    if (!isRupiah(band?.tick)) throw new TypeError('Invalid price steps: a tick must be a whole rupiah amount.');
    if (last ? below !== undefined && below !== null : !isRupiah(below) || below <= previous) throw new TypeError('Invalid price steps: the bands must rise and end open.');
    previous = below;
    return { below: last ? null : toMoney(below), tick: toMoney(band.tick) };
  });
}

/** The step at a price, as money; null when the steps are not known. */
export function priceStepAt(price, steps) {
  if (!steps) return null;
  const minor = moneyToMinor(price);
  return steps.find((band) => band.below === null || minor < moneyToMinor(band.below)).tick;
}

/** Whether a price is a whole multiple of its step; null when the steps are not known (then nobody but the server can say). */
export function isOnPriceStep(price, steps) {
  const step = priceStepAt(price, steps);
  return step === null ? null : moneyToMinor(price) % moneyToMinor(step) === 0n;
}
