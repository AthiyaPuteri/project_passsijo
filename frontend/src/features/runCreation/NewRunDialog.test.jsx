// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newRunPreviewOf } from './newRunFixture.js';
import { NewRunDialog } from './NewRunDialog.jsx';

afterEach(() => { document.body.style.overflow = ''; }); // a test that mounts two dialogs would otherwise leave the scroll lock of the first behind
const show = (variant, extra = {}) => {
  const { dialog, nameOf } = newRunPreviewOf(variant);
  const handlers = { onConfirm: vi.fn(), onBack: vi.fn() };
  const view = render(<NewRunDialog draft={dialog.draft} nameOf={nameOf} busy={dialog.busy === true} {...handlers} {...extra} />);
  return { ...view, ...handlers };
};
// nothing about deleting, nothing invented about money, orders or positions, no fee
const FORBIDDEN = /hapus|menghapus|reset seluruh|dihapus|dikembalikan|dilepas|\bRp\b|\d\.\d{3}\b|biaya|fee|jumlah order|posisi/i;

describe('NewRunDialog (FigCraft s42), Batch 15c: what it says', () => {
  it('is a modal dialog named by its heading and described by its first sentence, with the run that is closed, that the history stays, and that the starting cash is the server\'s', () => {
    show('confirm');
    const dialog = screen.getByRole('dialog', { name: 'Mulai run baru?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Run 2 ditutup dan run baru dibuka untuk akun ini');
    expect(within(dialog).getByText('Run yang ditutup')).toBeInTheDocument();
    expect(within(dialog).getByText('Run yang ditutup').nextSibling).toHaveTextContent(/^Run 2, sejak 1 Des 2026/);
    expect(within(dialog).getByText('Riwayat run lama').nextSibling).toHaveTextContent('Tetap tersimpan');
    expect(within(dialog).getByText('Modal awal run baru').nextSibling).toHaveTextContent('Ditentukan server');
  });

  it('says the old run is CLOSED and ARCHIVED, never deleted, and that this can not be undone from the app', () => {
    show('confirm');
    const text = screen.getByRole('dialog').textContent;
    expect(text).toMatch(/ditutup dan diarsipkan; riwayatnya tetap tersimpan di server/);
    expect(text).toMatch(/Mulai run baru tidak bisa diurungkan/);
    expect(text).toMatch(/tidak dapat dibuka lagi dari aplikasi ini/);
  });

  it('names the server\'s own reasons to refuse (the OpenAPI sentence) as the server\'s, not as something the screen has checked', () => {
    show('confirm');
    expect(screen.getByRole('dialog')).toHaveTextContent('Server menolaknya jika run ini masih punya order terbuka, dana yang masih ditahan, transaksi yang belum diselesaikan, atau transfer yang menunggu.');
  });

  it('does NOT show a starting cash, a count of orders or positions, a fee, "released funds" or any word for deleting (nothing is deleted; nothing is known before the server answers)', () => {
    show('confirm');
    expect(document.body.textContent).not.toMatch(FORBIDDEN);
    expect(screen.queryByText(/10\.000\.000|Rp/)).not.toBeInTheDocument();
  });

  it('a run without a start time is drawn without one (no invented date)', () => {
    show('confirm-undated');
    expect(screen.getByText('Run yang ditutup').nextSibling).toHaveTextContent(/^Run 2$/);
    expect(document.body.textContent).not.toMatch(/sejak/);
  });

  it('a run whose number is not known is called just "Run", never by its internal id', () => {
    show('confirm', { nameOf: undefined });
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Run ditutup dan run baru dibuka untuk akun ini');
    expect(document.body.textContent).not.toMatch(/402/);
  });

  it('the buttons: "Batal" goes back; "Mulai run baru" confirms', () => {
    show('confirm');
    expect(screen.getByRole('button', { name: 'Batal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mulai run baru' })).toBeInTheDocument();
  });
});

describe('NewRunDialog: behaviour', () => {
  it('the buttons call their callbacks, and only those', async () => {
    const user = userEvent.setup();
    const view = show('confirm');
    await user.click(screen.getByRole('button', { name: 'Mulai run baru' }));
    expect(view.onConfirm).toHaveBeenCalledTimes(1);
    expect(view.onBack).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Batal' }));
    expect(view.onBack).toHaveBeenCalledTimes(1);
  });

  it('opens with focus on the HEADING (not a tab stop), makes the page behind inert, stops its scrolling, and gives everything back when it closes, with focus on the control that opened it', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Mulai run baru';
    document.body.append(opener);
    opener.focus();
    const { unmount } = show('confirm');
    expect(screen.getByRole('heading', { name: 'Mulai run baru?' })).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Mulai run baru?' })).toHaveAttribute('tabindex', '-1');
    expect(opener).toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(opener).not.toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('');
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('Escape goes back; Tab and Shift+Tab stay inside the dialog; a click on the backdrop neither closes it nor takes focus out', async () => {
    const user = userEvent.setup();
    const view = show('confirm');
    const back = screen.getByRole('button', { name: 'Batal' });
    const confirm = screen.getByRole('button', { name: 'Mulai run baru' });
    await user.tab();
    expect(back).toHaveFocus();
    await user.tab();
    expect(confirm).toHaveFocus();
    await user.tab(); // wraps: the last control to the first
    expect(back).toHaveFocus();
    await user.tab({ shift: true }); // and back to the last
    expect(confirm).toHaveFocus();
    await user.click(document.querySelector('.fixed.inset-0'));
    expect(view.onBack).not.toHaveBeenCalled();
    expect(confirm).toHaveFocus(); // the press did not pull focus out
    await user.keyboard('{Escape}');
    expect(view.onBack).toHaveBeenCalledTimes(1);
  });

  it('while the request is being sent (busy): the confirm button is aria-disabled and aria-busy (NOT disabled, so focus stays), and its click, Escape and "Batal" do nothing', async () => {
    const user = userEvent.setup();
    const view = show('confirming-busy');
    const working = screen.getByRole('button', { name: 'Memulai…' });
    expect(working).toHaveAttribute('aria-disabled', 'true');
    expect(working).toHaveAttribute('aria-busy', 'true');
    expect(working).not.toBeDisabled();
    working.focus();
    expect(working).toHaveFocus();
    await user.click(working);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Batal' }));
    expect(view.onConfirm).not.toHaveBeenCalled();
    expect(view.onBack).not.toHaveBeenCalled();
  });

  it('keeps the SAME button element when it turns busy (keyboard focus is not lost)', () => {
    const { dialog } = newRunPreviewOf('confirm');
    const { rerender } = render(<NewRunDialog draft={dialog.draft} onConfirm={() => {}} onBack={() => {}} />);
    const before = screen.getByRole('button', { name: 'Mulai run baru' });
    before.focus();
    rerender(<NewRunDialog draft={dialog.draft} busy onConfirm={() => {}} onBack={() => {}} />);
    const after = screen.getByRole('button', { name: 'Memulai…' });
    expect(after).toBe(before);
    expect(after).toHaveFocus();
  });

  it('describes the confirm button by the warning, so a screen reader reads that it can not be undone with it', () => {
    show('confirm');
    expect(screen.getByRole('button', { name: 'Mulai run baru' })).toHaveAccessibleDescription(/Mulai run baru tidak bisa diurungkan/);
  });

  it('draws what it is given and changes nothing it is given', () => {
    const { dialog } = newRunPreviewOf('confirm');
    const snapshot = JSON.stringify(dialog.draft);
    show('confirm');
    expect(JSON.stringify(dialog.draft)).toBe(snapshot);
  });
});

describe('NewRunDialog: every variant avoids the forbidden words', () => {
  it.each(['confirm', 'confirm-undated', 'confirming-busy'])('%s', (variant) => {
    show(variant);
    expect(document.body.textContent).not.toMatch(FORBIDDEN);
  });
});

describe('NewRunDialog: motion (guide L05)', () => {
  it('the backdrop and the dialog come in together on opening; when it replaces the result panel it has no entrance', () => {
    const { unmount } = show('confirm');
    expect(screen.getByRole('dialog')).toHaveClass('mo-sheet');
    expect(screen.getByRole('dialog').closest('.mo-backdrop')).not.toBeNull();
    unmount();
    show('confirm', { entrance: false });
    expect(screen.getByRole('dialog')).not.toHaveClass('mo-sheet');
    expect(document.querySelector('.mo-backdrop')).toBeNull();
  });
});
