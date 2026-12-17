import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Link, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../../app/providers.jsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';

let shouldThrow;
function Fragile() {
  if (shouldThrow) throw new Error('secret internal detail: db password is hunter2');
  return <p>isi aman</p>;
}

beforeEach(() => {
  shouldThrow = true;
  vi.spyOn(console, 'error').mockImplementation(() => {}); // React logs a caught render error
});
afterEach(() => vi.restoreAllMocks());

describe('ErrorBoundary', () => {
  it('renders its children when nothing fails', () => {
    shouldThrow = false;
    render(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByText('isi aman')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a safe message instead of the broken screen, and never any text from the error', () => {
    render(
      <ErrorBoundary>
        <Fragile />
      </ErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Terjadi kesalahan pada halaman ini');
    expect(alert.textContent).not.toMatch(/secret|hunter2|password|Error:|at Fragile/i);
  });

  it('reports the error once through onError', () => {
    const onError = vi.fn();
    render(
      <ErrorBoundary onError={onError}>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it('"Coba lagi" tries again without reloading, and recovers when the cause is gone', async () => {
    render(
      <ErrorBoundary onError={() => {}}>
        <Fragile />
      </ErrorBoundary>,
    );
    shouldThrow = false;
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(screen.getByText('isi aman')).toBeInTheDocument();
  });

  it('shows the message again when it still fails', async () => {
    render(
      <ErrorBoundary onError={() => {}}>
        <Fragile />
      </ErrorBoundary>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('"Muat ulang halaman" reloads the page', async () => {
    const reload = vi.fn();
    const original = globalThis.location;
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { ...original, reload } });
    render(
      <ErrorBoundary onError={() => {}}>
        <Fragile />
      </ErrorBoundary>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Muat ulang halaman' }));
    expect(reload).toHaveBeenCalledTimes(1);
    Object.defineProperty(globalThis, 'location', { configurable: true, value: original });
  });

  it('resets by itself when a reset key changes', () => {
    const { rerender } = render(
      <ErrorBoundary resetKeys={['a']} onError={() => {}}>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    shouldThrow = false;
    rerender(
      <ErrorBoundary resetKeys={['a']} onError={() => {}}>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument(); // same keys: stays in the error state
    rerender(
      <ErrorBoundary resetKeys={['b']} onError={() => {}}>
        <Fragile />
      </ErrorBoundary>,
    );
    expect(screen.getByText('isi aman')).toBeInTheDocument();
  });
});

describe('AppProviders: the boundary of the app', () => {
  function Route() {
    const { pathname } = useLocation();
    if (pathname === '/rusak') throw new Error('boom');
    return <p>halaman {pathname}</p>;
  }

  it('a crashed page does not keep the app on the error screen after the user navigates away', async () => {
    render(
      <MemoryRouter initialEntries={['/rusak']}>
        <AppProviders>
          <Route />
        </AppProviders>
        <Link to="/baik">ke halaman baik</Link>
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'ke halaman baik' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('halaman /baik')).toBeInTheDocument();
  });
});
