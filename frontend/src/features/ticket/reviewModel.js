import { isCanonicalMoney } from '../../utils/money.js';
import { ORDER_TYPE, TIME_IN_FORCE, groupDigits } from './ticketModel.js';

/**
 * The model of the order REVIEW (Batch 13c), PURE: no React, no request, no store. It turns what the ticket knows (the evaluation of ticketModel.js, the instrument, the side's own figure) into the one object the
 * review dialog draws. It only SELECTS and LABELS verified values; it computes no value, fee, total, tax, tick or reservation.
 *
 * - `estimates` (value, fees, total) is an INPUT, given only by a source that is verified for it. The contract has no such source before an order is sent (TKT-02), so in the application it is always null and every
 *   one of the three is "unavailable" (never zero). The `estimatedFees` of a placed order's response is not a pre-submission estimate and is never used here.
 * - `confirmable` is false ALWAYS: sending an order is Batch 14. A review that is `ready` still only says what the ticket would ask for.
 * - The last market price is a different thing from the limit price the customer typed; it is carried apart (`lastPrice`) and never stands in for the limit price.
 */
const SIDE_WORD = Object.freeze({ BUY: 'beli', SELL: 'jual' });
const SIDE_LABEL = Object.freeze({ BUY: 'Beli', SELL: 'Jual' });

const isId = (value) => Number.isSafeInteger(value) && value > 0;
const money = (value) => (isCanonicalMoney(value) ? value : null);

const BLOCKER_TEXT = Object.freeze({
  inputSyntax: { invalid: 'Isian harga atau jumlah belum benar.', incomplete: 'Harga limit dan jumlah belum diisi.' },
  quantityUnit: { invalid: 'Jumlah belum dapat dikirim sebagai lembar.', incomplete: 'Jumlah belum diisi.', unverified: 'Ukuran lot saham belum diberikan, jadi lot belum dapat diubah menjadi lembar.' },
  instrumentIdentity: { unverified: 'Data saham belum tersedia.' },
  tradability: { invalid: 'Saham ini tidak dapat diperdagangkan saat ini.', unverified: 'Belum pasti saham ini dapat diperdagangkan (status sesi belum terverifikasi).' },
  accountRun: { unverified: 'Akun dan periode simulasi belum dipilih.' },
  priceRule: { pending: 'Kelipatan harga belum ditetapkan dalam kontrak API (TKT-01).' },
  priceLimit: { pending: 'Batas harga harian belum ditetapkan dalam kontrak API (TKT-01).' },
  funding: { invalid: 'Jumlah melebihi saham yang bisa dijual.', unverified: 'Dana atau saham yang tersedia belum dapat dibaca.', pending: 'Kecukupan daya beli belum dapat dipastikan tanpa perkiraan biaya (TKT-02).' },
  estimates: { pending: 'Perkiraan nilai, biaya, dan total belum tersedia dari API sebelum order dikirim (TKT-02).' },
});
const KIND = Object.freeze({ invalid: 'invalid', incomplete: 'incomplete', unverified: 'unavailable', pending: 'contract-pending' });

/**
 * @param {object} input
 * @param {{ instrumentId: number, symbol: string, name: string, lotSize: number | null } | null} input.instrument
 * @param {string} input.side 'BUY' | 'SELL'
 * @param {ReturnType<typeof import('./ticketModel.js').evaluateTicket>} input.evaluation
 * @param {{ kind: 'money' | 'text', value: string } | null} input.funds the side's own VERIFIED figure (buying power or sellable shares), null when not known
 * @param {string | null} [input.lastPrice] the latest market price (a reference, not the limit price)
 * @param {{ value: string | null, fees: string | null, total: string | null } | null} [input.estimates] from a verified source only; null in the application today
 * @returns {object} see the fields below
 */
export function buildReview({ instrument, side, evaluation, funds, lastPrice = null, estimates = null }) {
  const blockers = [];
  const known = side === 'BUY' || side === 'SELL';
  if (!known) blockers.push({ kind: 'unavailable', check: 'side', message: 'Sisi order tidak dikenal.' });
  if (!instrument || !isId(instrument.instrumentId)) blockers.push({ kind: 'unavailable', check: 'instrumentIdentity', message: BLOCKER_TEXT.instrumentIdentity.unverified });
  if (evaluation && evaluation.checks) {
    for (const [check, state] of Object.entries(evaluation.checks)) {
      if (state === 'verified') continue;
      if (check === 'instrumentIdentity' && blockers.some((b) => b.check === 'instrumentIdentity')) continue;
      const message = BLOCKER_TEXT[check]?.[state];
      if (message) blockers.push({ kind: KIND[state], check, message });
    }
  } else {
    blockers.push({ kind: 'unavailable', check: 'evaluation', message: 'Isian tiket belum dapat diperiksa.' });
  }
  const given = estimates && typeof estimates === 'object' ? { value: money(estimates.value), fees: money(estimates.fees), total: money(estimates.total) } : { value: null, fees: null, total: null };
  const estimatesComplete = given.value !== null && given.fees !== null && given.total !== null;
  if (estimates !== null && !estimatesComplete) blockers.push({ kind: 'unavailable', check: 'estimates', message: 'Perkiraan dari sumber resmi tidak lengkap.' });

  const blockedBy = (kind) => blockers.some((b) => b.kind === kind);
  const status = blockedBy('unavailable') ? 'unavailable' : blockedBy('invalid') ? 'invalid' : blockedBy('incomplete') ? 'incomplete' : blockedBy('contract-pending') ? 'contract-pending' : 'ready';
  // ready = the ticket is eligible AND the estimates are in hand; a review can never be "ready" from a missing rule.
  const ready = status === 'ready' && evaluation.reviewEligible === true && estimatesComplete;
  if (status === 'ready' && !ready) blockers.push({ kind: 'contract-pending', check: 'estimates', message: BLOCKER_TEXT.estimates.pending }); // eligible, but no verified estimate in hand: still not ready
  const showFigures = known && instrument && isId(instrument.instrumentId) && evaluation && evaluation.syntaxValid;

  return {
    status: status === 'ready' && !ready ? 'contract-pending' : status,
    side: known ? side : null,
    sideLabel: known ? SIDE_LABEL[side] : null,
    word: known ? SIDE_WORD[side] : null,
    instrument: instrument && isId(instrument.instrumentId) ? { instrumentId: instrument.instrumentId, symbol: instrument.symbol, name: instrument.name } : null,
    orderType: ORDER_TYPE,
    timeInForce: TIME_IN_FORCE,
    orderTypeLabel: 'Limit, berlaku hari ini',
    price: showFigures ? evaluation.price.price : null,
    lots: showFigures ? evaluation.lots.lots : null,
    shares: showFigures ? evaluation.shares : null,
    sharesText: showFigures ? groupDigits(evaluation.shares) : null,
    lotSize: instrument ? instrument.lotSize : null,
    funds: known && funds && (funds.kind === 'money' ? money(funds.value) !== null : typeof funds.value === 'string') ? { label: side === 'BUY' ? 'Daya beli' : 'Bisa dijual', kind: funds.kind, value: funds.value } : null,
    fundsLabel: known ? (side === 'BUY' ? 'Daya beli' : 'Bisa dijual') : null,
    lastPrice: money(lastPrice),
    estimates: given,
    blockers,
    confirmable: false,
  };
}

/** What a review was built from: the context (session, account, run, instrument), the side, the typed values and the facts it depends on. Nothing is stored; it is a value to compare. */
export function reviewSnapshot(review, contextKey) {
  return Object.freeze({
    contextKey,
    side: review.side,
    instrumentId: review.instrument ? review.instrument.instrumentId : null,
    price: review.price,
    lots: review.lots,
    shares: review.shares,
    fundsValue: review.funds ? review.funds.value : null,
    blocked: review.blockers.filter((b) => b.kind === 'unavailable' || b.kind === 'invalid').map((b) => b.check).sort().join(','),
  });
}

/** True only while the review is exactly the one the snapshot was taken from. Any change of context, side, price, quantity, the side's figure or of a blocking fact (e.g. trading status) makes it stale. */
export function isReviewCurrent(snapshot, review, contextKey) {
  if (!snapshot) return false;
  const now = reviewSnapshot(review, contextKey);
  return Object.keys(now).every((key) => now[key] === snapshot[key]);
}
