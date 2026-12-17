import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '../components/index.js';
import { StandaloneScreen } from './StandaloneScreen.jsx';

const DEFAULT_MESSAGE = 'Untuk keamanan, masuk lagi untuk melanjutkan. Order yang sudah dikirim tetap berjalan dan tidak ikut dibatalkan.';

export function SessionEndedScreen({ notice, remembersPage, onConfirm }) {
  const id = useId();
  const action = useRef(null);

  useLayoutEffect(() => {
    action.current?.focus();
  }, []);

  // The dialog has one interactive element, so both tab directions return focus to the action.
  const handleKey = (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') event.preventDefault();
    if (event.key === 'Tab') action.current?.focus();
  };

  const hasSpecificMessage = ['REFRESH_TOKEN_REUSED', 'REFRESH_LOCK_UNAVAILABLE', 'REFRESH_SIGN_OUT_PENDING'].includes(notice.reason);

  return (
    <StandaloneScreen>
      <div
        data-testid="session-ended-backdrop"
        className="mo-backdrop fixed inset-0 z-50 overflow-y-auto bg-ink/50 p-4"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) event.preventDefault();
        }}
      >
        <div className="pointer-events-none grid min-h-full place-items-center">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={id + '-title'}
            aria-describedby={id + '-description'}
            onKeyDown={handleKey}
            className="mo-sheet pointer-events-auto flex w-full max-w-col-minor flex-col gap-5 rounded-lg bg-panel p-6 shadow-overlay sm:p-8"
          >
            <h1 id={id + '-title'} className="text-section text-ink">Sesi Anda berakhir</h1>
            <p id={id + '-description'} className="text-body text-ink-2">
              {hasSpecificMessage ? notice.message : DEFAULT_MESSAGE}
            </p>
            <Button ref={action} fullWidth onClick={onConfirm}>Masuk lagi</Button>
            {remembersPage && (
              <p className="text-caption text-ink-3">Setelah masuk, Anda kembali ke halaman ini.</p>
            )}
          </section>
        </div>
      </div>
    </StandaloneScreen>
  );
}
