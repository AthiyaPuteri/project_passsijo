import { translate } from '../../i18n/translate.js';
import { UNINTERPRETABLE_CODES } from '../../services/appError.js';
import { formatIDR, isCanonicalMoney, minorToMoney, moneyToMinor, parseMoneyInput } from '../../utils/money.js';
import { FUNDING_MESSAGES } from './messages.js';

/** Quick amounts, in whole rupiah (as typed: dots for thousands). */
export const PRESETS = Object.freeze(['1.000.000', '5.000.000', '10.000.000']);

/** The words of the screen for one direction, read from the address (`?direction=WITHDRAW`); anything else is a top-up. */
export const directionOf = (value) => (value === 'WITHDRAW' ? 'WITHDRAW' : 'TOP_UP');

/**
 * Checks what the customer typed. A withdrawal above the withdrawable cash is caught here first (the server checks it again: INSUFFICIENT_FUNDS).
 * The daily top-up limit is not readable before sending, so only the server checks it.
 * @returns {{ ok: true, value: string } | { ok: false, key: string, values?: object }}
 */
export function checkAmount(text, direction, withdrawable) {
  const parsed = parseMoneyInput(text);
  if (!parsed.ok) return { ok: false, key: `amount.${parsed.code}` };
  if (moneyToMinor(parsed.value) <= 0n) return { ok: false, key: 'amount.NOT_POSITIVE' };
  if (direction === 'WITHDRAW' && isCanonicalMoney(withdrawable) && moneyToMinor(parsed.value) > moneyToMinor(withdrawable)) {
    return { ok: false, key: 'amount.ABOVE_WITHDRAWABLE', values: { max: formatIDR(withdrawable) } };
  }
  return { ok: true, value: parsed.value };
}

/** The available cash after the transfer, or null when it cannot be worked out. */
export function cashAfter(settledCash, direction, amount) {
  if (!isCanonicalMoney(settledCash) || !isCanonicalMoney(amount)) return null;
  const delta = moneyToMinor(amount);
  return minorToMoney(moneyToMinor(settledCash) + (direction === 'TOP_UP' ? delta : -delta));
}

/** Money as the customer types it (for the "Semua" button): whole rupiah with dots, and the cents after a comma only when there are any. */
export function typedMoney(value) {
  if (!isCanonicalMoney(value) || value.startsWith('-')) return '';
  const [whole, cents] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return cents === '00' ? grouped : `${grouped},${cents}`;
}

const STATUS_TONES = { COMPLETED: 'naik', FAILED: 'turun', REQUESTED: 'menunggu' };

/** One row of the history, in words. The amount is signed: money in is "+", money out is "−". */
export function describeTransfer(row, language = 'id') {
  const say = (key, values) => translate(FUNDING_MESSAGES, language, key, values);
  const failed = row.status === 'FAILED';
  const note = failed ? say(['TOP_UP_LIMIT_REACHED', 'INSUFFICIENT_FUNDS'].includes(row.failureCode) ? `failure.${row.failureCode}` : 'failure.other') : row.bankLabel ? say('via', { bank: row.bankLabel }) : null;
  return {
    id: row.transferId,
    direction: row.direction,
    kind: say(`direction.${row.direction}`),
    amount: row.direction === 'TOP_UP' ? row.amount : `-${row.amount}`,
    failed,
    statusTone: STATUS_TONES[row.status] ?? 'netral',
    statusText: say(`status.${row.status}`),
    at: row.completedAt ?? row.failedAt ?? row.createdAt,
    note,
  };
}

const money = (value) => (isCanonicalMoney(value) ? formatIDR(value) : null);

/**
 * The words for a transfer that did not complete.
 * `uncertain`: the answer was lost (network, timeout, a 5xx or a success that could not be read), so the money MAY have moved: the same intent is sent again with the same key, never a new one.
 * On a RESEND only the server's own refusal of the request (400, 404, 409, 422) settles it: an expired sign-in, a 429 or the 403 of a web filter comes before the server looked at the key, so it says nothing about the first send.
 * @param {boolean} [isMasked] balances are hidden (the eye button), so the available cash is not told
 * @param {boolean} [isResend] the same key was sent before
 * @returns {{ tone: 'error' | 'uncertain', text: string, uncertain: boolean, requestId: string | null }}
 */
export function describeTransferFailure(error, language = 'id', isMasked = false, isResend = false) {
  const say = (key, values) => translate(FUNDING_MESSAGES, language, key, values);
  const status = error?.status ?? null;
  const code = error?.code ?? '';
  const values = error?.details?.values ?? {};
  const requestId = error?.requestId ?? null;
  const definite = (text) => ({ tone: 'error', text, uncertain: false, requestId });

  if (isResend && (error?.outcomeUncertain === true || ![400, 404, 409, 422].includes(status) || UNINTERPRETABLE_CODES.includes(code))) {
    const words = status === 401 ? 'error.auth' : code === 'SERVICE_PAUSED' ? 'uncertain.paused' : status === 429 ? 'uncertain.busy' : 'uncertain';
    return { tone: 'uncertain', text: say(words), uncertain: true, requestId };
  }
  if (code === 'TRANSFERS_DISABLED') return definite(say('error.disabled'));
  if (status === 401) return definite(say('error.auth'));
  if (code === 'TOP_UP_LIMIT_REACHED') {
    const limit = money(values.dailyLimit);
    const used = money(values.usedToday);
    return definite(limit && used ? say('error.TOP_UP_LIMIT_REACHED', { limit, used }) : say('error.TOP_UP_LIMIT_REACHED.plain'));
  }
  if (code === 'INSUFFICIENT_FUNDS') {
    const available = isMasked ? null : money(values.available);
    return definite(available ? say('error.INSUFFICIENT_FUNDS', { available }) : say('error.INSUFFICIENT_FUNDS.plain'));
  }
  if (code === 'SERVICE_PAUSED') return definite(say('error.SERVICE_PAUSED'));
  if (code === 'PAPER_RUN_CLOSED') return definite(say('error.PAPER_RUN_CLOSED'));
  if (code === 'VALIDATION_FAILED') return definite(say('error.VALIDATION_FAILED'));
  if (error?.outcomeUncertain === true || (status !== null && status >= 500)) return { tone: 'uncertain', text: say('uncertain'), uncertain: true, requestId };
  return definite(say('error.other'));
}
