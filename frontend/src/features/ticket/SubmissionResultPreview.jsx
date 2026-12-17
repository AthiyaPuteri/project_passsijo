import { useState } from 'react';
import { resultPreviewOf } from './resultFixture.js';
import { SubmissionResultPanel } from './SubmissionResultPanel.jsx';

/**
 * The order result panel with ILLUSTRATIVE states (development, mock mode only; see StockDetailRoute). It sits in a plain scrim, not a real dialog: the dialog that will hold it is a later batch.
 *
 * Batch 14d: "Periksa status" only moves the preview to its RECOVERING state (no timer, no request, nothing stored, no order exists), so the focus and the words of that change can be tried with a real keyboard. There is no way back from it but "Kembali"
 * (a timer would break the repository rule that timers live in the poller and the HTTP client only: src/hooks/architecture.test.js). The other buttons only close the preview.
 */
export default function SubmissionResultPreview({ variant, onClose }) {
  const [current, setCurrent] = useState(variant);
  const props = resultPreviewOf(current);
  if (!props) return null;
  return (
    <div className="mo-backdrop fixed inset-0 z-50 overflow-y-auto bg-ink/50 p-4">
      <div className="pointer-events-none grid min-h-full place-items-center">
        <div className="mo-sheet pointer-events-auto w-full max-w-col-minor min-w-0 rounded-lg bg-panel p-5 shadow-overlay sm:p-8">
          <SubmissionResultPanel {...props} onClose={onClose} onRecover={() => setCurrent('recovering')} onRetry={onClose} onOpenOrder={onClose} onOpenOrders={onClose} />
        </div>
      </div>
    </div>
  );
}
