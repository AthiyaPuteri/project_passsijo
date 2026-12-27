// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NEW_RUN_PREVIEW_VARIANTS, newRunPreviewOf } from './newRunFixture.js';
import { NewRunResultPanel } from './NewRunResultPanel.jsx';

const RESULT_VARIANTS = NEW_RUN_PREVIEW_VARIANTS.filter((variant) => !variant.startsWith('confirm'));
const show = (variant, handlers = {}) => render(<NewRunResultPanel {...newRunPreviewOf(variant)} {...handlers} />);
// nothing about deleting, no invented cash, positions, performance, released funds, fee, or a completed "reset"
const FORBIDDEN = /hapus|menghapus|reset seluruh|dihapus|dikembalikan|dilepas|refund|biaya|\bfee\b|jumlah order|order yang dibatalkan|posisi (baru|lama)|kinerja (naik|turun)|reset berhasil/i;

describe('NewRunResultPanel (FigCraft s42 blocked state, and the states the design does not have), Batch 15c: what each state says', () => {
  it('CREATED: "dikonfirmasi server", the old run closed with its history kept, the new run, and ONLY the server\'s own figures (start time, starting cash "menurut server", rules version)', () => {
    show('created');
    expect(screen.getByRole('heading', { level: 2, name: 'Run baru dikonfirmasi server' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Run 2 sudah ditutup dan riwayatnya tetap tersimpan. Run 3 dimulai.');
    expect(screen.getByText('Run yang ditutup').nextSibling).toHaveTextContent('Run 2');
    expect(screen.getByText('Run baru').nextSibling).toHaveTextContent('Run 3');
    expect(screen.getByText('Dimulai')).toBeInTheDocument();
    expect(screen.getByText('Modal awal (menurut server)')).toBeInTheDocument();
    expect(screen.getByText('Versi aturan').nextSibling).toHaveTextContent('SIM-RULES-1.2');
    expect(screen.getByText('Kas, posisi, dan kinerja run baru dibaca dari server; angkanya tidak dihitung di layar ini')).toBeInTheDocument();
  });

  it('CREATED with only the identities the server must give: no start time, no starting cash, no rules version is drawn (null is not zero, and nothing is made up)', () => {
    show('created-minimal');
    expect(screen.queryByText('Dimulai')).not.toBeInTheDocument();
    expect(screen.queryByText('Modal awal (menurut server)')).not.toBeInTheDocument();
    expect(screen.queryByText('Versi aturan')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Rp\s?0|0,00/);
    expect(screen.getByText('Run baru').nextSibling).toHaveTextContent('Run 3');
  });

  it('no state shows an internal run id: a run is called by its number, or just "Run" when the number is not known', () => {
    for (const variant of RESULT_VARIANTS) {
      const { unmount } = show(variant);
      expect(document.body.textContent, variant).not.toMatch(/40[23]/);
      unmount();
    }
    show('created', { nameOf: undefined });
    expect(screen.getByText('Run baru').nextSibling).toHaveTextContent(/^Run$/);
    expect(document.body.textContent).not.toMatch(/40[23]/);
  });

  it('CREATED by a recheck says it was confirmed by a recheck; a replayed answer says it is the stored answer: no third run', () => {
    show('created-recovered');
    expect(screen.getByRole('status')).toHaveTextContent('Status ini dipastikan lewat pemeriksaan ulang');
    const { runState } = newRunPreviewOf('created');
    render(<NewRunResultPanel runState={{ ...runState, outcome: { ...runState.outcome, replayed: true } }} />);
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('tidak ada run ketiga');
  });

  it('OUTCOME_UNCERTAIN: "belum pasti", neither "run lama masih berjalan" nor "run baru sudah ada", one action "Periksa status", no retry', () => {
    show('uncertain');
    expect(screen.getByRole('heading', { level: 2, name: 'Hasil run baru belum pasti' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Belum dapat dipastikan apakah run baru sudah dimulai.');
    expect(screen.getByRole('status')).toHaveTextContent('mungkin sudah dimulai, mungkin belum');
    expect(screen.getByText('Jangan anggap run lama masih berjalan atau run baru sudah ada. Periksa status dulu.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Periksa status' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /coba lagi|mulai run baru|kirim ulang/i })).not.toBeInTheDocument();
  });

  it('OUTCOME_UNCERTAIN after a check with no receipt says that is not proof, and counts the checks', () => {
    show('uncertain-notfound');
    expect(screen.getByRole('status')).toHaveTextContent('Itu belum berarti run baru tidak dimulai');
    expect(screen.getByRole('status')).toHaveTextContent('Sudah diperiksa 2 kali.');
  });

  it('an observation of the account\'s runs is a FACT ABOUT THE ACCOUNT, not the result of this request: another run being active does not say this request started it', () => {
    show('uncertain-observed');
    expect(screen.getByRole('status')).toHaveTextContent('Saat diperiksa, run aktif akun ini adalah Run 3.');
    expect(screen.getByRole('status')).toHaveTextContent('Itu belum menunjukkan apakah permintaan ini yang memulainya.');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('belum pasti');
    expect(screen.queryByText('Run baru dikonfirmasi server')).not.toBeInTheDocument();
  });

  it('RECOVERING: says nothing new is sent; the check button is aria-disabled and aria-busy (NOT disabled) and its click does nothing', async () => {
    const user = userEvent.setup();
    const onRecover = vi.fn();
    show('recovering', { onRecover });
    expect(screen.getByRole('status')).toHaveTextContent('Sedang memeriksa ke server. Tidak ada permintaan run baru yang dikirim.');
    const button = screen.getByRole('button', { name: 'Memeriksa…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).not.toBeDisabled();
    await user.click(button);
    expect(onRecover).not.toHaveBeenCalled();
    expect(document.querySelector('section')).toHaveAttribute('aria-busy', 'true');
  });

  it('REJECTED BLOCKED: the server\'s own reasons in general words, NO count and NO order number, "Lihat order terbuka" (a navigation) and no retry', async () => {
    const user = userEvent.setup();
    const onOpenOrders = vi.fn();
    show('rejected-blocked', { onOpenOrders });
    expect(screen.getByRole('heading', { level: 2, name: 'Run baru tidak dimulai' })).toBeInTheDocument();
    const text = screen.getByRole('status').textContent;
    expect(text).toMatch(/order terbuka, dana yang masih ditahan, transaksi yang belum diselesaikan, atau transfer yang menunggu/);
    expect(text).toMatch(/Rincian jumlahnya belum dapat ditampilkan di sini/);
    expect(text).not.toMatch(/\d+ order|order \d+|\(\d+\)|#\d+/);
    expect(screen.queryByRole('button', { name: /coba lagi/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lihat order terbuka' }));
    expect(onOpenOrders).toHaveBeenCalledTimes(1);
  });

  it('REJECTED RUN_CLOSED says no new run was made and to reload; a temporary refusal offers "Coba lagi" (same intent); a stored refusal offers neither retry nor "Lihat order terbuka"', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const first = show('rejected-closed', { onRetry });
    expect(screen.getByRole('status')).toHaveTextContent('Tidak ada run baru yang dibuat dari permintaan ini.');
    expect(screen.queryByRole('button', { name: /coba lagi|lihat order terbuka/i })).not.toBeInTheDocument();
    first.unmount();
    show('rejected-unavailable', { onRetry });
    expect(screen.getByRole('status')).toHaveTextContent('Run baru belum dimulai.');
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('AUTH_REQUIRED: the sign-in ended before the request was processed', () => {
    show('auth');
    expect(screen.getByRole('heading', { level: 2, name: 'Perlu masuk lagi' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Sesi masuk berakhir sebelum permintaan diproses');
    expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument();
  });

  it('unavailable (the attempt is gone): says the status can not be checked from here and points to the Portofolio; no key, no retry, no check', async () => {
    const user = userEvent.setup();
    const onOpenOrders = vi.fn();
    show('unavailable', { onOpenOrders });
    expect(screen.getByRole('heading', { level: 2, name: 'Status run baru sebelumnya tidak dapat diperiksa' })).toBeInTheDocument();
    expect(screen.getByText('Periksa Portofolio untuk run yang aktif sebelum memulai run baru lagi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buka Portofolio' }));
    expect(onOpenOrders).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /coba lagi|periksa status/i })).not.toBeInTheDocument();
  });

  it('CREATING: says the request is being sent and offers no second action', () => {
    show('creating');
    expect(screen.getByRole('heading', { level: 2, name: 'Memulai run baru…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Memulai…' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('IDLE, CONFIRMING (the dialog draws that) and a CREATED state without a run draw nothing', () => {
    for (const runState of [null, { status: 'IDLE', attempt: null, outcome: null }, { status: 'CONFIRMING', attempt: null, outcome: null }, { status: 'CREATED', attempt: null, outcome: null }]) {
      const { container, unmount } = render(<NewRunResultPanel runState={runState} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});

describe('NewRunResultPanel: words that must never appear', () => {
  it.each(RESULT_VARIANTS)('%s', (variant) => {
    show(variant);
    expect(document.body.textContent).not.toMatch(FORBIDDEN);
  });

  it('only the `created` variant shows a figure of money, and only the starting cash the SERVER gave, labelled "menurut server"', () => {
    for (const variant of RESULT_VARIANTS) {
      const { unmount } = show(variant);
      const hasMoney = /Rp|\d\.\d{3}/.test(document.body.textContent);
      if (variant === 'created' || variant === 'created-recovered') {
        expect(hasMoney, variant).toBe(true);
        expect(document.body.textContent).toMatch(/Modal awal \(menurut server\)/);
      } else {
        expect(hasMoney, variant).toBe(false);
      }
      unmount();
    }
  });
});

describe('NewRunResultPanel: accessibility', () => {
  it('has one accessible heading naming the region, ONE live region (atomic) with the message, and a state told in words', () => {
    show('uncertain');
    const region = screen.getByRole('region', { name: 'Hasil run baru belum pasti' });
    expect(within(region).getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveAttribute('aria-atomic', 'true');
    expect(screen.getAllByRole('heading')).toHaveLength(1);
  });

  it('puts keyboard focus on the heading when it appears (the pressed control is gone), and the heading is not a tab stop', () => {
    show('created');
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('moves focus to the heading when the state changes, but NOT between OUTCOME_UNCERTAIN and RECOVERING, where the check button keeps the focus', () => {
    const { rerender } = render(<NewRunResultPanel {...newRunPreviewOf('uncertain')} />);
    const check = screen.getByRole('button', { name: 'Periksa status' });
    check.focus();
    rerender(<NewRunResultPanel {...newRunPreviewOf('recovering')} />);
    const checking = screen.getByRole('button', { name: 'Memeriksa…' });
    expect(checking).toBe(check);
    expect(checking).toHaveFocus();
    rerender(<NewRunResultPanel {...newRunPreviewOf('created-recovered')} />);
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
  });

  it('"Kembali" is a real button reachable by keyboard and works with Enter and Space', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    show('created', { onClose });
    await user.tab();
    expect(screen.getByRole('button', { name: 'Kembali' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('describes the check button by the warning', () => {
    show('uncertain');
    expect(screen.getByRole('button', { name: 'Periksa status' })).toHaveAccessibleDescription('Jangan anggap run lama masih berjalan atau run baru sudah ada. Periksa status dulu.');
  });

  it('draws what it is given and changes nothing it is given', () => {
    const props = newRunPreviewOf('created');
    const snapshot = JSON.stringify(props);
    render(<NewRunResultPanel {...props} />);
    expect(JSON.stringify(props)).toBe(snapshot);
  });
});
