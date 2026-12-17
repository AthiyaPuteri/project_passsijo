import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockDataBadge } from './MockDataBadge.jsx';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('MockDataBadge', () => {
  it('renders the default label when visible', () => {
    render(<MockDataBadge visible />);
    expect(screen.getByText('Data contoh')).toBeVisible();
  });

  it('supports a custom label', () => {
    render(<MockDataBadge visible label="Data contoh lokal" />);
    expect(screen.getByText('Data contoh lokal')).toBeInTheDocument();
  });

  it('renders nothing when not visible', () => {
    const { container } = render(<MockDataBadge visible={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is shown by default in mock mode', () => {
    vi.stubEnv('VITE_API_MODE', 'mock');
    render(<MockDataBadge />);
    expect(screen.getByText('Data contoh')).toBeInTheDocument();
  });

  it.each(['real', ''])('is hidden by default when VITE_API_MODE is "%s"', (mode) => {
    vi.stubEnv('VITE_API_MODE', mode);
    const { container } = render(<MockDataBadge />);
    expect(container).toBeEmptyDOMElement();
  });

  it('does not talk about simulation or real transactions (that is SimulationBanner)', () => {
    render(<MockDataBadge visible />);
    expect(document.body.textContent).not.toMatch(/simulasi|transaksi|akun asli/i);
  });

  it('uses a decorative icon and does not rely on colour alone', () => {
    const { container } = render(<MockDataBadge visible />);
    expect(container.querySelector('[data-icon="info"]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Data contoh')).toBeVisible();
  });
});
