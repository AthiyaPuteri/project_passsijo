import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ModeSwitch } from './ModeSwitch.jsx';

describe('ModeSwitch', () => {
  it('is a named group showing Simulasi as the current mode', () => {
    render(<ModeSwitch />);
    expect(screen.getByRole('group', { name: 'Mode akun' })).toBeInTheDocument();
    expect(screen.getByText('Simulasi')).toHaveAttribute('aria-current', 'true');
  });

  it('shows "Akun asli" as a disabled button with the visible note "(segera hadir)"', () => {
    render(<ModeSwitch />);
    const real = screen.getByRole('button', { name: 'Akun asli (segera hadir)' });
    expect(real).toBeDisabled();
    expect(real).toBeVisible();
  });

  it('has no other interactive control', () => {
    render(<ModeSwitch />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('does nothing when the disabled segment is clicked', async () => {
    const user = userEvent.setup();
    const { container } = render(<ModeSwitch />);
    const before = container.innerHTML;
    await user.click(screen.getByRole('button', { name: /Akun asli/ }));
    await user.click(screen.getByText('Simulasi'));
    expect(container.innerHTML).toBe(before);
    expect(screen.getByText('Simulasi')).toHaveAttribute('aria-current', 'true');
  });

  it('is skipped by the Tab key: there is nothing to focus in it', async () => {
    const user = userEvent.setup();
    render(<ModeSwitch />);
    await user.tab();
    expect(document.body).toHaveFocus();
    expect(screen.getByRole('button', { name: /Akun asli/ })).not.toHaveFocus();
  });

  it('accepts only layout styling (no mode or onChange props are used)', () => {
    const { container } = render(<ModeSwitch className="ml-auto" mode="real" onChange={() => {}} />);
    expect(container.firstChild).toHaveClass('ml-auto');
    expect(screen.getByText('Simulasi')).toHaveAttribute('aria-current', 'true');
  });
});
