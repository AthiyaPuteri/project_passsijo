import { buildReview } from './reviewModel.js';
import { evaluateTicket } from './ticketModel.js';

/**
 * ILLUSTRATIVE data for the development preview of the review dialog (REVIEW_PREVIEW; dev server in mock mode only, see StockDetailRoute). Not customer data, not a quote and not a verified estimate: the amounts of
 * the "full" variants exist only to compare the layout with FigCraft s18/s36. Nothing in the application imports this file except the preview.
 */
const INSTRUMENT = Object.freeze({ instrumentId: 1, symbol: 'DEMO-A', name: 'Saham sintetis A', status: 'ACTIVE', lotSize: 100 });
const ILLUSTRATIVE_ESTIMATES = Object.freeze({ value: '2750000.00', fees: '4125.00', total: '2754125.00' });

const live = (side, extra = {}) => evaluateTicket({ side, priceText: '5.500', lotsText: '5', instrument: INSTRUMENT, quote: { tradingStatus: 'TRADING' }, sellable: { kind: 'known', value: 1000 }, fundsKnown: true, workspaceKnown: true, ...extra });
// What a review would look like once every constraint is verified (the evaluation is stated, not computed: the real model cannot say it today).
const allVerified = (side) => ({ ...live(side), reviewEligible: true, checks: { inputSyntax: 'verified', quantityUnit: 'verified', instrumentIdentity: 'verified', tradability: 'verified', accountRun: 'verified', priceRule: 'verified', priceLimit: 'verified', funding: 'verified', estimates: 'verified' } });

export const REVIEW_PREVIEW_VARIANTS = Object.freeze(['buy', 'sell', 'buy-pending', 'sell-pending', 'missing']);

export function reviewPreviewOf(variant) {
  switch (variant) {
    case 'buy': return buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: allVerified('BUY'), funds: { kind: 'money', value: '4992500.00' }, lastPrice: '5500.00', estimates: ILLUSTRATIVE_ESTIMATES });
    case 'sell': return buildReview({ instrument: INSTRUMENT, side: 'SELL', evaluation: allVerified('SELL'), funds: { kind: 'text', value: '1.000 lembar' }, lastPrice: '5500.00', estimates: ILLUSTRATIVE_ESTIMATES });
    case 'buy-pending': return buildReview({ instrument: INSTRUMENT, side: 'BUY', evaluation: live('BUY'), funds: { kind: 'money', value: '4992500.00' }, lastPrice: '5500.00' }); // what the application builds today
    case 'sell-pending': return buildReview({ instrument: INSTRUMENT, side: 'SELL', evaluation: live('SELL'), funds: { kind: 'text', value: '1.000 lembar' }, lastPrice: '5500.00' });
    case 'missing': return buildReview({ instrument: null, side: 'BUY', evaluation: live('BUY', { instrument: null, fundsKnown: false, workspaceKnown: false }), funds: null });
    default: return null;
  }
}
