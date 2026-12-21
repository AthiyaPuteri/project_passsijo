// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { InlineNotice } from './InlineNotice.jsx';

describe('InlineNotice', () => {
  it.each([['success', 'status', 'Berhasil'], ['info', 'status', 'Info'], ['uncertain', 'alert', 'Belum pasti'], ['error', 'alert', 'Gagal']])('%s is said in words and announced as %s', (tone, role, label) => {
    render(<InlineNotice tone={tone}>Isi pesan</InlineNotice>);
    const box = screen.getByRole(role);
    expect(box).toHaveTextContent(`${label}: Isi pesan`);
  });

  it('draws an action and a dismiss button that only call what they were given', async () => {
    const onClick = vi.fn();
    const onDismiss = vi.fn();
    render(<InlineNotice tone="uncertain" action={{ label: 'Periksa lagi', onClick }} onDismiss={onDismiss}>x</InlineNotice>);
    await userEvent.click(screen.getByRole('button', { name: 'Periksa lagi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('shows no buttons when none are given, and an unknown tone is a plain info', () => {
    render(<InlineNotice tone="loud">x</InlineNotice>);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Info: x');
  });
});
