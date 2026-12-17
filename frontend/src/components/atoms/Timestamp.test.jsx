import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Timestamp } from './Timestamp.jsx';

describe('Timestamp', () => {
  it('shows an instant in Asia/Jakarta with a dot between hour and minute', () => {
    render(<Timestamp value="2026-12-10T07:06:00Z" />);
    expect(screen.getByText('10 Des 2026, 14.06 WIB')).toBeInTheDocument();
  });

  it('can show only the time', () => {
    render(<Timestamp value="2026-12-10T07:05:00Z" kind="time" />);
    expect(screen.getByText('14.05 WIB')).toBeInTheDocument();
  });

  it('rolls over to the next day in Jakarta', () => {
    render(<Timestamp value="2026-12-31T20:00:00Z" />);
    expect(screen.getByText('1 Jan 2027, 03.00 WIB')).toBeInTheDocument();
  });

  it('can include seconds', () => {
    render(<Timestamp value="2026-12-14T08:30:45Z" withSeconds />);
    expect(screen.getByText('14 Des 2026, 15.30.45 WIB')).toBeInTheDocument();
  });

  it('never uses a colon between hour and minute', () => {
    render(<Timestamp value="2026-12-10T07:06:00Z" />);
    expect(screen.getByText(/WIB/).textContent).not.toMatch(/\d:\d/);
  });

  it('shows a business date without any time-zone shift', () => {
    render(<Timestamp value="2026-12-01" kind="date" />);
    expect(screen.getByText('1 Des 2026')).toBeInTheDocument();
  });

  it('keeps the source value untouched in the dateTime attribute', () => {
    render(<Timestamp value="2026-12-10T07:06:00Z" />);
    const element = screen.getByText('10 Des 2026, 14.06 WIB');
    expect(element.tagName).toBe('TIME');
    expect(element).toHaveAttribute('datetime', '2026-12-10T07:06:00Z');
  });

  it('shows a placeholder for null or undefined, not a made-up time', () => {
    const { rerender } = render(<Timestamp value={null} />);
    expect(screen.getByText('Belum tersedia')).toBeInTheDocument();
    rerender(<Timestamp />);
    expect(screen.getByText('Belum tersedia')).toBeInTheDocument();
    expect(screen.queryByText(/1970|WIB/)).not.toBeInTheDocument();
  });

  it.each(['2026-12-10T07:06:00', '2026-13-10T07:06:00Z', 'kemarin', '', 1765000000000])(
    'shows "Waktu tidak valid" for the instant %j',
    (value) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<Timestamp value={value} />);
      expect(screen.getByText('Waktu tidak valid')).toBeInTheDocument();
    },
  );

  it('rejects a bad business date and an unknown kind', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<Timestamp value="2027-02-29" kind="date" />);
    expect(screen.getByText('Waktu tidak valid')).toBeInTheDocument();
    rerender(<Timestamp value="2026-12-10T07:06:00Z" kind="weird" />);
    expect(screen.getByText('Waktu tidak valid')).toBeInTheDocument();
  });
});
