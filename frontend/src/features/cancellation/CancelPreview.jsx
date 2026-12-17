import { useState } from 'react';
import { CancelOrderDialog } from './CancelOrderDialog.jsx';
import { CancelResultPanel } from './CancelResultPanel.jsx';
import { cancelPreviewOf } from './cancelFixture.js';

/**
 * The cancellation dialog and result panel with ILLUSTRATIVE states (development, mock mode only; see StockDetailRoute). The result panel sits in a plain scrim, not a real dialog: the dialog that will hold it is a later batch.
 *
 * Nothing is sent and nothing exists: "Periksa status" only moves the preview to its RECOVERING state (no timer, no request, nothing stored), so the focus and the words of that change can be tried with a real keyboard; every other button only
 * closes the preview. No timer: a timer would break the repository rule that timers live in the poller and the HTTP client only (src/hooks/architecture.test.js).
 */
export default function CancelPreview({ variant, onClose }) {
  const [current, setCurrent] = useState(variant);
  const props = cancelPreviewOf(current);
  if (!props) return null;
  if (props.dialog) return <CancelOrderDialog draft={props.dialog.draft} lotSize={props.lotSize} busy={props.dialog.busy === true} onConfirm={onClose} onBack={onClose} />;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink/50 p-4">
      <div className="pointer-events-none grid min-h-full place-items-center">
        <div className="pointer-events-auto w-full max-w-col-minor min-w-0 rounded-lg bg-panel p-5 shadow-overlay sm:p-8">
          <CancelResultPanel {...props} onClose={onClose} onRecover={() => setCurrent('recovering')} onRetry={onClose} onReview={onClose} onOpenOrders={onClose} />
        </div>
      </div>
    </div>
  );
}
