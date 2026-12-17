import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SearchBar } from './SearchBar.jsx';

function Harness({ onSubmit, ...props }) {
  const [value, setValue] = useState('');
  return <SearchBar label="Cari saham" value={value} onValueChange={setValue} onSubmit={onSubmit} {...props} />;
}

describe('SearchBar', () => {
  it('is a search landmark with an accessible name and a placeholder', () => {
    render(<Harness placeholder="Saring kode atau nama" />);
    expect(screen.getByRole('search')).toBeInTheDocument();
    const input = screen.getByRole('searchbox', { name: 'Cari saham' });
    expect(input).toHaveAttribute('placeholder', 'Saring kode atau nama');
  });

  it('reports typed text through onValueChange', async () => {
    render(<Harness />);
    const input = screen.getByRole('searchbox', { name: 'Cari saham' });
    await userEvent.setup().type(input, 'demo');
    expect(input).toHaveValue('demo');
  });

  it('submits the current value with Enter and does not reload the page', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    await user.type(screen.getByRole('searchbox'), 'demo-a{Enter}');
    expect(onSubmit).toHaveBeenCalledWith('demo-a');
    expect(fireEvent.submit(screen.getByRole('search'))).toBe(false); // default prevented
  });

  it('works without an onSubmit handler', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('searchbox'), 'x{Enter}');
    expect(screen.getByRole('searchbox')).toHaveValue('x');
  });

  it('shows the original search icon, hidden from assistive technology', () => {
    const { container } = render(<Harness />);
    const icon = container.querySelector('[data-icon="search"]');
    expect(icon).toBeInTheDocument();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('describes the box with the hint text', () => {
    render(<Harness hint="Pencarian ke seluruh pasar belum tersedia." />);
    expect(screen.getByRole('searchbox')).toHaveAccessibleDescription('Pencarian ke seluruh pasar belum tersedia.');
  });

  it('focuses the input when its label is activated and shows the focus on the box', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('Cari saham')); // the visually hidden label
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('does not call onSubmit when disabled', async () => {
    const onSubmit = vi.fn();
    render(<SearchBar label="Cari" value="abc" onValueChange={() => {}} onSubmit={onSubmit} disabled />);
    await userEvent.setup().type(screen.getByRole('searchbox'), '{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is reachable by keyboard and can be disabled', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SearchBar label="Cari" value="" onValueChange={() => {}} />);
    await user.tab();
    expect(screen.getByRole('searchbox')).toHaveFocus();
    rerender(<SearchBar label="Cari" value="" onValueChange={() => {}} disabled />);
    expect(screen.getByRole('searchbox')).toBeDisabled();
  });
});
