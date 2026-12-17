import { moneyDirection } from '../../utils/money.js';

/** Text colour per direction of a money value (gain, loss, neutral). Single source for MoneyText and QuoteSummary. */
export const DIRECTION_TONE_CLASS = { up: 'text-gain', down: 'text-loss', flat: 'text-ink' };

/**
 * Colour class for a signed canonical money value; a neutral grey when the value is
 * missing or invalid (never a gain/loss colour for unknown data).
 * @param {unknown} value
 * @returns {string}
 */
export function directionToneClass(value) {
  try {
    return DIRECTION_TONE_CLASS[moneyDirection(value)];
  } catch {
    return 'text-ink-2';
  }
}
