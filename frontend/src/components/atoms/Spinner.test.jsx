import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Spinner } from './Spinner.jsx';

describe('Spinner', () => {
  it('announces a status with a text label', () => {
    render(<Spinner />);
    expect(screen.getByRole('status')).toHaveTextContent('Memuat…');
  });

  it('accepts a custom label', () => {
    render(<Spinner label="Memuat harga…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Memuat harga…');
  });

  it('does not rely on the animation alone: the ring is hidden and the text remains', () => {
    const { container } = render(<Spinner />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Memuat…')).toBeInTheDocument();
  });

  it('uses the medium size and warns for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render(<Spinner size="huge" />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '20');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Spinner: unknown size "huge"'));
  });

  it.each([
    ['sm', '14'],
    ['md', '20'],
    ['lg', '32'],
  ])('size %s is %s px', (size, px) => {
    const { container } = render(<Spinner size={size} />);
    expect(container.querySelector('svg')).toHaveAttribute('width', px);
  });

  it('can be decorative inside a control that already has a label', () => {
    render(<Spinner decorative />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
