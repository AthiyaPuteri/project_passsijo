import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MoneyText } from './MoneyText.jsx';

describe('MoneyText', () => {
  it.each([
    ['10492500.00', 'Rp10.492.500,00'],
    ['0.00', 'Rp0,00'],
    ['0.05', 'Rp0,05'],
    ['5000.00', 'Rp5.000,00'],
    ['9007199254740993.99', 'Rp9.007.199.254.740.993,99'],
  ])('formats %s as %s (no space after Rp)', (value, expected) => {
    render(<MoneyText value={value} />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it('shows a placeholder for null, never Rp0', () => {
    render(<MoneyText value={null} />);
    expect(screen.getByText('Belum tersedia')).toBeInTheDocument();
    expect(screen.queryByText(/Rp/)).not.toBeInTheDocument();
    expect(screen.queryByText(/0,00/)).not.toBeInTheDocument();
  });

  it('treats undefined like null', () => {
    render(<MoneyText />);
    expect(screen.getByText('Belum tersedia')).toBeInTheDocument();
  });

  it('allows a custom placeholder for table cells', () => {
    render(<MoneyText value={null} placeholder="—" />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('uses the mathematical minus U+2212 for negative values', () => {
    render(<MoneyText value="-492500.00" />);
    expect(screen.getByText('\u2212Rp492.500,00')).toBeInTheDocument();
    expect(screen.queryByText(/-Rp/)).not.toBeInTheDocument();
  });

  it('can show a leading plus for positive values', () => {
    render(<MoneyText value="492500.00" signed />);
    expect(screen.getByText('+Rp492.500,00')).toBeInTheDocument();
  });

  it('shows prices without the currency symbol when symbol is false', () => {
    render(<MoneyText value="5500.00" symbol={false} />);
    expect(screen.getByText('5.500,00')).toBeInTheDocument();
    expect(screen.queryByText(/Rp/)).not.toBeInTheDocument();
  });

  it('auto tone adds a trend mark, spoken text, and a colour for gains', () => {
    const { container } = render(<MoneyText value="492500.00" signed tone="auto" />);
    expect(screen.getByText('+Rp492.500,00')).toBeInTheDocument();
    expect(screen.getByText(/naik/)).toHaveClass('sr-only');
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('text-gain');
  });

  it('auto tone marks losses with text, not only colour', () => {
    const { container } = render(<MoneyText value="-12.50" tone="auto" />);
    expect(screen.getByText('\u2212Rp12,50')).toBeInTheDocument();
    expect(screen.getByText(/turun/)).toHaveClass('sr-only');
    expect(container.firstChild).toHaveClass('text-loss');
  });

  it('auto tone shows a dash and "tetap" for zero', () => {
    render(<MoneyText value="0.00" tone="auto" />);
    expect(screen.getByText(/tetap/)).toHaveClass('sr-only');
    expect(screen.getByText('—')).toHaveAttribute('aria-hidden', 'true');
  });

  it('does not show trend marks unless asked', () => {
    const { container } = render(<MoneyText value="10.00" />);
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it.each(['10', '10.5', 'abc', '', 10, 10.5, {}, 'Rp10.00', '1,000.00'])(
    'shows "Data tidak valid" for %j without throwing',
    (value) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<MoneyText value={value} />);
      expect(screen.getByText('Data tidak valid')).toBeInTheDocument();
    },
  );

  it('does not change the value it receives', () => {
    const value = '10492500.00';
    render(<MoneyText value={value} signed />);
    expect(value).toBe('10492500.00');
  });

  it.each(['display', 'secondary', 'body', 'label'])('renders the same text in the %s size', (size) => {
    render(<MoneyText value="10492500.00" size={size} />);
    expect(screen.getByText('Rp10.492.500,00')).toBeInTheDocument();
  });

  it('falls back to the body size and warns for an unknown size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<MoneyText value="1.00" size="huge" />);
    expect(screen.getByText('Rp1,00')).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('MoneyText: unknown size "huge"'));
  });

  it('falls back to the default tone and warns for an unknown tone', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<MoneyText value="1.00" tone="purple" />);
    expect(screen.getByText('Rp1,00')).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('MoneyText: unknown tone "purple"'));
  });

  it('does not warn for the supported tones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <>
        <MoneyText value="1.00" tone="default" />
        <MoneyText value="1.00" tone="gain" />
        <MoneyText value="-1.00" tone="loss" />
        <MoneyText value="1.00" tone="auto" />
      </>,
    );
    expect(warn).not.toHaveBeenCalled();
  });
});
