import { OrderReviewDialog } from './OrderReviewDialog.jsx';
import { reviewPreviewOf } from './reviewFixture.js';

/** The order review dialog with ILLUSTRATIVE data (development, mock mode only; see StockDetailRoute). It exists to compare the look with FigCraft s18/s36 and to measure it in a browser. */
export default function OrderReviewPreview({ variant, onClose }) {
  const review = reviewPreviewOf(variant);
  return review ? <OrderReviewDialog review={review} onClose={onClose} /> : null;
}
