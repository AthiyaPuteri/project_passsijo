import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ComingSoon } from './ComingSoon.jsx';
import { EmptyState, ErrorState, LoadingState, StaleNotice, UnavailableState } from './StateViews.jsx';

describe('LoadingState', () => {
  it('announces a readable label once; the placeholder bars are decorative', () => {
    const { container } = render(<LoadingState shape="table" rows={4} columns={2} />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Memuat…');
    expect(screen.getByText('Memuat…')).not.toHaveClass('sr-only'); // the words outlive the light over the bars
    expect(container.querySelector('[data-skeleton="table"]')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('.mo-bone')).toHaveLength(8);
  });

  it('uses a custom label', () => {
    render(<LoadingState label="Memeriksa sesi…" />);
    expect(screen.getByText('Memeriksa sesi…')).toBeInTheDocument();
  });
});

describe('ErrorState', () => {
  it('is announced as an alert with a title and a safe default message', () => {
    render(<ErrorState />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Data tidak dapat dimuat' })).toBeInTheDocument();
    expect(screen.getByText('Terjadi kesalahan. Coba lagi sebentar lagi.')).toBeInTheDocument();
  });

  it('shows the caller\'s message and the request reference', () => {
    render(<ErrorState title="Order tidak dapat dimuat" message="Server sedang sibuk." requestId="req-42" />);
    expect(screen.getByText('Server sedang sibuk.')).toBeInTheDocument();
    expect(screen.getByText('Kode referensi: req-42')).toBeInTheDocument();
  });

  it('shows no reference when there is none', () => {
    render(<ErrorState requestId={null} />);
    expect(screen.queryByText(/Kode referensi/)).not.toBeInTheDocument();
  });

  it('calls the retry callback, and only that (it makes no request itself)', async () => {
    const onRetry = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<ErrorState onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('has no retry button without a callback', () => {
    render(<ErrorState />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the retrying state and blocks a second click', async () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} retrying />);
    const button = screen.getByRole('button', { name: /Memuat ulang/ });
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('a custom retry label is used', () => {
    render(<ErrorState onRetry={() => {}} retryLabel="Muat ulang order" />);
    expect(screen.getByRole('button', { name: 'Muat ulang order' })).toBeInTheDocument();
  });

  it('ignores a retry that is not a function', () => {
    render(<ErrorState onRetry="oops" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('EmptyState', () => {
  it('says what is empty, with an optional description and action', () => {
    render(<EmptyState title="Belum ada order pada simulasi ini." description="Order Anda akan tampil di sini." action={<a href="/app/market">Buka Pasar</a>} />);
    expect(screen.getByRole('heading', { name: 'Belum ada order pada simulasi ini.' })).toBeInTheDocument();
    expect(screen.getByText('Order Anda akan tampil di sini.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buka Pasar' })).toBeInTheDocument();
  });

  it('is not an error: no alert role', () => {
    render(<EmptyState title="Kosong" />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('StaleNotice', () => {
  it('says the data is older, with its time in WIB', () => {
    render(<StaleNotice asOf="2026-12-10T07:06:00Z" />);
    expect(screen.getByRole('status')).toHaveTextContent('Pembaruan terakhir gagal. Data di bawah mungkin sudah tidak terbaru.');
    expect(screen.getByRole('status')).toHaveTextContent('Data per 10 Des 2026, 14.06 WIB.');
  });

  it('works without a time', () => {
    render(<StaleNotice />);
    expect(screen.getByRole('status')).not.toHaveTextContent('Data per');
  });

  it('offers a refresh only when given a callback, and calls it', async () => {
    const onRefresh = vi.fn();
    const { rerender } = render(<StaleNotice />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<StaleNotice onRefresh={onRefresh} />);
    await userEvent.click(screen.getByRole('button', { name: 'Muat ulang' }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('UnavailableState', () => {
  it('explains that the capability is not available, with no action', () => {
    render(<UnavailableState />);
    expect(screen.getByRole('heading', { name: 'Layanan belum tersedia' })).toBeInTheDocument();
    expect(screen.getByText('Fitur ini sedang tidak tersedia. Coba lagi nanti.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('uses a custom title and message', () => {
    render(<UnavailableState title="Pengiriman order dijeda" message="Order baru belum dapat dikirim." />);
    expect(screen.getByText('Pengiriman order dijeda')).toBeInTheDocument();
    expect(screen.getByText('Order baru belum dapat dikirim.')).toBeInTheDocument();
  });
});

describe('ComingSoon', () => {
  it('shows "Segera hadir" and has no action at all', () => {
    render(<ComingSoon title="Asisten riset AI" description="Nanti Anda bisa bertanya." />);
    const card = screen.getByRole('region', { name: 'Asisten riset AI, segera hadir' });
    expect(card).toHaveTextContent('Segera hadir');
    expect(card).toHaveTextContent('Nanti Anda bisa bertanya.');
    expect(card.querySelector('a, button, input, select, textarea, [tabindex]')).toBeNull();
  });

  it('is not the same as the unavailable state (no alert or status role)', () => {
    render(<ComingSoon title="Akun asli" />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('embedded states (Batch 9c): inside a card that already has its own panel', () => {
  it('Loading, Error and Empty draw no panel of their own', () => {
    const { container } = render(
      <>
        <LoadingState embedded label="Memuat posisi…" />
        <ErrorState embedded message="Gagal." />
        <EmptyState embedded title="Kosong." />
      </>,
    );
    for (const element of container.children) expect(element.className).not.toMatch(/shadow-card|rounded-card|bg-panel/);
  });

  it('the headings of embedded states are level 3 (the card owns the level 2), and not embedded they stay level 2', () => {
    const { rerender } = render(<><ErrorState embedded title="Gagal" /><EmptyState embedded title="Kosong" /></>);
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Gagal', 'Kosong']);
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
    rerender(<><ErrorState title="Gagal" /><EmptyState title="Kosong" /></>);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2);
  });

  it('the status and the alert roles are kept', () => {
    render(<><LoadingState embedded label="Memuat posisi…" /><ErrorState embedded /></>);
    expect(screen.getByRole('status')).toHaveTextContent('Memuat posisi…');
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
