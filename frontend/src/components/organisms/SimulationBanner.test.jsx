import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SimulationBanner } from './SimulationBanner.jsx';

describe('SimulationBanner', () => {
  it('shows the app wording by default', () => {
    render(<SimulationBanner />);
    expect(screen.getByRole('note')).toHaveTextContent(
      'Mode simulasi: semua saldo, harga, dan order memakai uang virtual.',
    );
  });

  it('shows the public wording for login screens', () => {
    render(<SimulationBanner variant="public" />);
    expect(screen.getByRole('note')).toHaveTextContent(
      'BIONS adalah tempat latihan: semua saldo, harga, dan order memakai uang virtual.',
    );
  });

  it.each(['app', 'public'])('the %s variant says balances, prices and orders are virtual', (variant) => {
    render(<SimulationBanner variant={variant} />);
    const text = screen.getByRole('note').textContent;
    expect(text).toMatch(/saldo/);
    expect(text).toMatch(/harga/);
    expect(text).toMatch(/order/);
    expect(text).toMatch(/uang virtual/);
    expect(text).not.toMatch(/akun asli|dana sungguhan|RDN/i);
  });

  it('has no action without a destination', () => {
    render(<SimulationBanner actionLabel="Apa bedanya dengan akun asli?" />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Apa bedanya dengan akun asli?')).not.toBeInTheDocument();
  });

  it('has no action without a label', () => {
    render(<SimulationBanner actionHref="/bantuan" />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('renders a link action when there is a destination', () => {
    render(<SimulationBanner actionLabel="Pelajari" actionHref="/bantuan/simulasi" />);
    expect(screen.getByRole('link', { name: 'Pelajari' })).toHaveAttribute('href', '/bantuan/simulasi');
  });

  it('renders a button action that calls onAction', async () => {
    const onAction = vi.fn();
    render(<SimulationBanner actionLabel="Pelajari" onAction={onAction} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Pelajari' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('is not dismissible', () => {
    render(<SimulationBanner />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('uses the app wording and warns for an unknown variant', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<SimulationBanner variant="staff" />);
    expect(screen.getByRole('note')).toHaveTextContent('Mode simulasi: semua saldo, harga, dan order memakai uang virtual.');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('SimulationBanner: unknown variant "staff"'));
  });

  it('keeps the whole message in the accessibility tree (never hidden on small screens)', () => {
    render(<SimulationBanner variant="public" />);
    expect(screen.getByRole('note')).toBeVisible();
    expect(screen.getByRole('note')).not.toHaveAttribute('aria-hidden');
  });
});
