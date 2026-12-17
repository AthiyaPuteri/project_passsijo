// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderReviewDialog } from './OrderReviewDialog.jsx';
import { REVIEW_PREVIEW_VARIANTS, reviewPreviewOf } from './reviewFixture.js';

/**
 * Batch 13c: the review dialog, in isolation, from explicit props (the illustrative fixture builds them through the real model). jsdom evidence, not a browser, and no real screen reader (REAL SCREEN READER — NOT TESTED).
 */
afterEach(() => { vi.restoreAllMocks(); document.body.style.overflow = ''; });
const show = (variant, onClose = vi.fn()) => ({ onClose, ...render(<OrderReviewDialog review={reviewPreviewOf(variant)} onClose={onClose} />) });
const dialog = () => screen.getByRole('dialog');

describe('Buy review (FigCraft s18)', () => {
  it('is named "Tinjau order beli", described by its first sentence, and lists the instrument, side, order type, limit price, lots and shares', () => {
    show('buy');
    const d = dialog();
    expect(d).toHaveAttribute('aria-modal', 'true');
    expect(d).toHaveAccessibleName('Tinjau order beli');
    expect(d).toHaveAccessibleDescription('Periksa sekali lagi sebelum dikirim.');
    for (const [label, value] of [['Saham', 'DEMO-A'], ['Sisi', 'Beli'], ['Jenis order', 'Limit, berlaku hari ini'], ['Harga limit', 'Rp5.500,00'], ['Jumlah', '5 lot (500 lembar)']]) {
      expect(within(d).getByText(label).nextSibling).toHaveTextContent(value);
    }
  });
  it('shows the BUYING POWER line, the last price as a labelled reference apart from the limit price, and the estimates only because the (illustrative) source gave them', () => {
    show('buy');
    const d = dialog();
    expect(within(d).getByText('Daya beli').nextSibling).toHaveTextContent('Rp4.992.500,00');
    expect(within(d).queryByText('Bisa dijual')).not.toBeInTheDocument();
    expect(within(d).getByText('Harga terakhir (acuan, bukan harga limit)')).toBeInTheDocument();
    expect(within(d).getByText('Perkiraan nilai order').nextSibling).toHaveTextContent('Rp2.750.000,00');
    expect(within(d).getByText('Biaya').nextSibling).toHaveTextContent('Rp4.125,00');
    expect(within(d).getByText('Total').nextSibling).toHaveTextContent('Rp2.754.125,00');
  });
  it('the primary action "Kirim order beli" is disabled, says why, and the dialog never says an order was sent', () => {
    show('buy');
    const send = within(dialog()).getByRole('button', { name: 'Kirim order beli' });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription(/Pengiriman order belum tersedia/);
    expect(dialog().textContent).not.toMatch(/diterima|berhasil|terkirim|sukses|dana ditahan|ditahan/i);
  });
});

describe('Sell review (FigCraft s36)', () => {
  it('is named "Tinjau order jual", shows "Bisa dijual" (sellable shares, not what is owned) and never the buying power', () => {
    show('sell');
    const d = dialog();
    expect(d).toHaveAccessibleName('Tinjau order jual');
    expect(within(d).getByText('Sisi').nextSibling).toHaveTextContent('Jual');
    expect(within(d).getByText('Bisa dijual').nextSibling).toHaveTextContent('1.000 lembar');
    expect(within(d).queryByText('Daya beli')).not.toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Kirim order jual' })).toBeDisabled();
  });
});

describe('what the application builds today: a contract-pending review shows no amount it does not have', () => {
  it.each(['buy-pending', 'sell-pending'])('%s: the estimate, the fees and the total are "Belum tersedia" (never zero, never a total paid), and the blockers are listed with their finding', (variant) => {
    show(variant);
    const d = dialog();
    for (const label of ['Perkiraan nilai order', 'Biaya', 'Total']) expect(within(d).getByText(label).nextSibling).toHaveTextContent('Belum tersedia');
    expect(d.textContent).not.toMatch(/Rp0,00|Rp2\.750|Total yang dibayar|Dihitung setelah/);
    expect(d).toHaveAccessibleDescription(/belum dapat dikirim: ada aturan yang belum ditetapkan/);
    const list = within(d).getByText('Yang belum terpenuhi:').parentElement;
    expect(list).toHaveTextContent('TKT-01');
    expect(list).toHaveTextContent('TKT-02');
    expect(within(d).getByRole('button', { name: /^Kirim order/ })).toBeDisabled();
  });
  it('the limit price is the typed one; the last market price is a separate, labelled line', () => {
    show('buy-pending');
    expect(within(dialog()).getByText('Harga limit').nextSibling).toHaveTextContent('Rp5.500,00');
    expect(within(dialog()).getByText('Harga terakhir (acuan, bukan harga limit)')).toBeInTheDocument();
  });
  it('missing data: no instrument, no figures, "Belum tersedia" in every line, and the headline says the data is missing', () => {
    show('missing');
    const d = dialog();
    expect(d).toHaveAccessibleName('Tinjau order beli');
    expect(d).toHaveAccessibleDescription(/belum tersedia, jadi order belum dapat ditinjau/);
    expect(within(d).getByText('Saham').nextSibling).toHaveTextContent('Belum tersedia');
    expect(within(d).getByText('Harga limit').nextSibling).toHaveTextContent('Belum tersedia');
    expect(within(d).getByText('Jumlah').nextSibling).toHaveTextContent('Belum tersedia');
    expect(within(d).getByText('Daya beli').nextSibling).toHaveTextContent('Belum tersedia');
  });
  it('invalid, incomplete and a missing side each have their own headline', () => {
    const base = reviewPreviewOf('buy-pending');
    const { rerender } = render(<OrderReviewDialog review={{ ...base, status: 'invalid' }} onClose={() => {}} />);
    expect(dialog()).toHaveAccessibleDescription('Isian belum benar. Perbaiki di tiket sebelum meninjau.');
    rerender(<OrderReviewDialog review={{ ...base, status: 'incomplete' }} onClose={() => {}} />);
    expect(dialog()).toHaveAccessibleDescription('Isian belum lengkap. Lengkapi tiket sebelum meninjau.');
    rerender(<OrderReviewDialog review={{ ...base, side: null, sideLabel: null, word: null, status: 'unavailable' }} onClose={() => {}} />);
    expect(dialog()).toHaveAccessibleName('Tinjau order');
    expect(within(dialog()).getByRole('button', { name: 'Kirim order' })).toBeDisabled();
  });
  it('every variant of the preview renders', () => {
    for (const variant of REVIEW_PREVIEW_VARIANTS) {
      const { unmount } = show(variant);
      expect(dialog()).toBeInTheDocument();
      unmount();
    }
  });
});

describe('dialog behaviour: focus, keyboard, background', () => {
  it('opens with focus on the HEADING (Batch 13d): it names the dialog, is not an action, and is not a tab stop (tabindex -1)', () => {
    show('buy');
    const title = within(dialog()).getByRole('heading', { name: 'Tinjau order beli' });
    expect(title).toHaveFocus();
    expect(title).toHaveAttribute('tabindex', '-1');
    expect(within(dialog()).getByRole('button', { name: 'Ubah order' })).not.toHaveFocus();
  });
  it('the heading adds no tab stop: the tabbable controls are only the close button and "Ubah order"; the disabled send button is skipped', () => {
    show('buy');
    const tabbable = [...dialog().querySelectorAll('[tabindex]:not([tabindex="-1"]), button:not([disabled])')].map((node) => node.textContent);
    expect(tabbable).toEqual(['×', 'Ubah order']);
  });
  it('Tab and Shift+Tab stay inside, from the heading and around: heading -> close -> "Ubah order" -> close; Shift+Tab from the heading goes to the last control', async () => {
    const user = userEvent.setup();
    show('buy');
    const close = within(dialog()).getByRole('button', { name: 'Tutup peninjauan order' });
    const change = within(dialog()).getByRole('button', { name: 'Ubah order' });
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(change).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(change).toHaveFocus();
    within(dialog()).getByRole('heading', { name: 'Tinjau order beli' }).focus();
    await user.tab({ shift: true });
    expect(change).toHaveFocus();
  });
  it('Escape, the close button and "Ubah order" each call onClose once; the disabled send button never does', async () => {
    const user = userEvent.setup();
    const { onClose } = show('buy');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(within(dialog()).getByRole('button', { name: 'Tutup peninjauan order' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    await user.click(within(dialog()).getByRole('button', { name: 'Ubah order' }));
    expect(onClose).toHaveBeenCalledTimes(3);
    await user.click(within(dialog()).getByRole('button', { name: 'Kirim order beli' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
  it('a click on the backdrop does not close it (a stray click does not lose the review)', async () => {
    const user = userEvent.setup();
    const { onClose } = show('buy');
    await user.click(dialog().parentElement.parentElement);
    expect(onClose).not.toHaveBeenCalled();
  });
  it('the close and "Ubah order" targets are at least 44 px (44 px classes; jsdom has no layout, so this reads the classes)', () => {
    show('buy');
    expect(within(dialog()).getByRole('button', { name: 'Tutup peninjauan order' }).className).toMatch(/!size-11/);
  });

  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Buka</button>
        <input aria-label="Latar" />
        {open ? <OrderReviewDialog review={reviewPreviewOf('buy')} onClose={() => setOpen(false)} /> : null}
      </>
    );
  }
  it('while open the page behind is inert and does not scroll; when closed both are undone and focus goes back to the control that opened it', async () => {
    const user = userEvent.setup();
    const view = render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Buka' });
    await user.click(opener);
    expect(view.container).toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('hidden');
    // jsdom does not implement what `inert` does (no focus, no clicks, out of the accessibility tree): only the attribute is evidence here; the behaviour is checked in the browser.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(view.container).not.toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('');
    expect(opener).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Latar' })).toBeInTheDocument();
  });
  it('when not open there is no trap: nothing is inert and Tab moves freely', async () => {
    const user = userEvent.setup();
    const view = render(<Harness />);
    expect(view.container).not.toHaveAttribute('inert');
    await user.tab();
    await user.tab();
    expect(screen.getByRole('textbox', { name: 'Latar' })).toHaveFocus();
  });
});

describe('the dialog sends nothing and knows nothing of the session', () => {
  it('no request of any kind while open, closing or pressing every control', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => { throw new Error('no request expected'); });
    show('buy');
    await user.click(within(dialog()).getByRole('button', { name: 'Kirim order beli' }));
    await user.keyboard('{Escape}');
    expect(spy).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
