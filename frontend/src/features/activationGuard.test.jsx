// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderHeaderCard } from './orders/OrderHeaderCard.jsx';
import { RunCard } from './portfolio/RunCard.jsx';
import { OrderReviewDialog } from './ticket/OrderReviewDialog.jsx';
import { OrderTicket } from './ticket/OrderTicket.jsx';
import { reviewPreviewOf } from './ticket/reviewFixture.js';

/**
 * Batch 15d: the activation guard. The four customer-facing controls of the transactions (Cancel Order, Start New Run, Order Review and Order Submit) are RENDERED as the application renders them, and each is shown to be disabled, to carry its reason, and to send nothing
 * when it is clicked or pressed. This is behaviour evidence from the real components, next to the source and bundle evidence of the architecture tests (which are not repeated here).
 */
afterEach(() => { document.body.style.overflow = ''; });

const openOrder = { id: 1042, side: 'BUY', symbol: 'DEMO-A', status: 'PARTIALLY_FILLED', quantity: 500, filledQuantity: 200, lotSize: 100, submittedAt: '2026-12-17T04:00:00Z', expiresAt: '2026-12-17T09:00:00Z' };
const readyRun = { status: 'ready', data: { active: 'Run 2, sejak 1 Des 2026', capitalLabel: 'Modal bersih run', netContributions: '10000000.00', previous: 'Run 1, ditutup 30 Nov 2026' } };

function guarded(button, reasonPattern) {
  expect(button).toBeDisabled();
  expect(button.getAttribute('aria-describedby') ?? button.getAttribute('title')).toBeTruthy();
  if (reasonPattern) {
    const described = button.getAttribute('aria-describedby');
    const text = described ? document.getElementById(described)?.textContent : button.getAttribute('title');
    expect(text).toMatch(reasonPattern);
  }
}

describe('the activation guard: each customer-facing transaction control is disabled, explained and inert when rendered', () => {
  it('Cancel Order ("Batalkan sisa") on an open order: disabled, says cancelling is not available, and a click or key press sends nothing', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<OrderHeaderCard order={openOrder} />);
    const button = screen.getByRole('button', { name: /Batalkan sisa 3 lot/ });
    guarded(button, /Pembatalan order belum tersedia/);
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.keyDown(button, { key: ' ' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); // no confirmation opens
  });

  it('Cancel Order is not offered for a finished order at all', () => {
    for (const status of ['FILLED', 'CANCELED', 'REJECTED', 'EXPIRED']) {
      const { unmount } = render(<OrderHeaderCard order={{ ...openOrder, status, filledQuantity: status === 'FILLED' ? 500 : 200 }} />);
      expect(screen.queryByRole('button', { name: /Batalkan/ })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('Start New Run ("Mulai run baru"): disabled, says starting a new run is not available, and a click or key press sends nothing and opens nothing', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<RunCard section={readyRun} />);
    const button = screen.getByRole('button', { name: 'Mulai run baru' });
    guarded(button, /Memulai run baru belum tersedia/);
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Start New Run stays disabled in every state of the card (loading, error, ready)', () => {
    for (const section of [{ status: 'loading', data: null }, { status: 'error', data: null, errorMessage: 'x', retry: () => {} }, readyRun]) {
      const { unmount } = render(<RunCard section={section} />);
      expect(screen.getByRole('button', { name: 'Mulai run baru' })).toBeDisabled();
      unmount();
    }
  });

  it('Order Review ("Tinjau order") on the ticket: disabled, explained, inert', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<OrderTicket symbol="DEMO-A" lotSize={100} />);
    const button = screen.getByRole('button', { name: /Tinjau order beli/ });
    guarded(button);
    fireEvent.click(button);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Order Submit ("Kirim order") in the review dialog: disabled in EVERY variant, even the one where every requirement is "verified", and inert', () => {
    for (const variant of ['buy', 'sell', 'buy-pending', 'sell-pending', 'missing']) {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const onClose = vi.fn();
      const { unmount } = render(<OrderReviewDialog review={reviewPreviewOf(variant)} onClose={onClose} />);
      const send = screen.getAllByRole('button').find((button) => /^Kirim order/.test(button.textContent));
      expect(send, variant).toBeDefined();
      guarded(send, /Pengiriman order belum tersedia/);
      fireEvent.click(send);
      expect(fetchSpy, variant).not.toHaveBeenCalled();
      expect(onClose, variant).not.toHaveBeenCalled();
      unmount();
      fetchSpy.mockRestore();
    }
  });
});
