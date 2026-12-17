import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StatusBadge } from './StatusBadge.jsx';

const TONES = ['simulasi', 'usulan', 'naik', 'turun', 'menunggu', 'aktif', 'netral'];

describe('StatusBadge', () => {
  it.each(TONES)('renders the visible text for tone "%s" (status is never colour only)', (tone) => {
    render(<StatusBadge tone={tone}>Label {tone}</StatusBadge>);
    expect(screen.getByText(`Label ${tone}`)).toBeVisible();
  });

  it('uses different styling per tone', () => {
    const { rerender } = render(<StatusBadge tone="naik">Terisi</StatusBadge>);
    const up = screen.getByText('Terisi').className;
    rerender(<StatusBadge tone="turun">Terisi</StatusBadge>);
    expect(screen.getByText('Terisi').className).not.toBe(up);
  });

  it('still shows the text for an unknown tone, styled like "netral", and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { rerender } = render(<StatusBadge tone="mystery">Tidak dikenal</StatusBadge>);
    expect(screen.getByText('Tidak dikenal')).toBeVisible();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('StatusBadge: unknown tone "mystery"'));
    const unknownClass = screen.getByText('Tidak dikenal').className;
    rerender(<StatusBadge tone="netral">Tidak dikenal</StatusBadge>);
    expect(screen.getByText('Tidak dikenal').className).toBe(unknownClass);
  });

  it('keeps long labels inside the badge instead of overflowing it', () => {
    render(<StatusBadge tone="menunggu">Menunggu konfirmasi dari server simulasi untuk order ini</StatusBadge>);
    const badge = screen.getByText(/Menunggu konfirmasi dari server/);
    expect(badge).toHaveClass('min-h-6'); // grows with wrapped text; never a fixed height
    expect(badge).not.toHaveClass('h-6');
  });

  it('accepts a className for layout', () => {
    render(
      <StatusBadge tone="netral" className="ml-2">
        Dibatalkan
      </StatusBadge>,
    );
    expect(screen.getByText('Dibatalkan')).toHaveClass('ml-2');
  });
});
