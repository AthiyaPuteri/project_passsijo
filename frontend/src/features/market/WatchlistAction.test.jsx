// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WatchlistAction } from './WatchlistAction.jsx';

describe('WatchlistAction (the Pantauan button of Detail saham)', () => {
  it('without a controller it is the old disabled button, worded by `watched`', () => {
    const { rerender } = render(<WatchlistAction watchlist={null} watched={true} />);
    expect(screen.getByRole('button', { name: 'Hapus dari pantauan' })).toBeDisabled();
    rerender(<WatchlistAction watchlist={null} watched={false} />);
    expect(screen.getByRole('button', { name: 'Tambah ke pantauan' })).toBeDisabled();
    rerender(<WatchlistAction watchlist={null} watched={null} />);
    expect(screen.getByRole('button', { name: 'Pantauan' })).toBeDisabled();
  });

  it('unknown: disabled "Pantauan", no promise', () => {
    render(<WatchlistAction watchlist={{ state: 'unknown', busy: false, listName: null }} watched={null} />);
    expect(screen.getByRole('button', { name: 'Pantauan' })).toBeDisabled();
  });

  it('add and remove call the toggle once; busy shows a loading label and ignores a press', async () => {
    const onToggle = vi.fn();
    const { rerender } = render(<WatchlistAction watchlist={{ state: 'add', busy: false, listName: null, onToggle }} watched={false} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tambah ke pantauan' }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<WatchlistAction watchlist={{ state: 'remove', busy: true, listName: 'Pantauan Utama', onToggle }} watched />);
    const busy = screen.getByRole('button', { name: 'Menghapus…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await userEvent.setup().click(busy);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('manage: a link to the page, not a hidden multi-write', () => {
    render(<WatchlistAction watchlist={{ state: 'manage', busy: false, listName: null }} watched />);
    expect(screen.getByRole('link', { name: 'Kelola di Pantauan' })).toHaveAttribute('href', '/app/watchlists');
  });
});
