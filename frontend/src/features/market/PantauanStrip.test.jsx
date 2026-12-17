// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PantauanStrip } from './PantauanStrip.jsx';

afterEach(() => vi.restoreAllMocks());

const item = (over = {}) => ({ id: 1, symbol: 'DEMO-A', name: 'Saham sintetis A', last: '5500.00', observedAt: '2026-12-10T07:05:00Z', stale: false, suspended: null, ...over });
const ready = (items = [item(), item({ id: 2, symbol: 'DEMO-B', last: '1250.00' })], more = 0) => ({ status: 'ready', data: { items, more }, retry: vi.fn() });
const show = (section = ready()) => render(<PantauanStrip section={section} frameClass="mx-auto" />);
const strip = () => screen.getByRole('region', { name: 'Pantauan' });

describe('the Pantauan strip draws the state of its one read', () => {
  it('ready: the label, one link per instrument to ITS detail, each with the price of its own quote, and "Kelola pantauan" at the right', () => {
    show();
    const list = within(strip()).getByRole('list', { name: 'Saham pantauan' });
    const links = within(list).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/app/market/1', '/app/market/2']);
    expect(links[0]).toHaveTextContent('DEMO-A');
    expect(links[0]).toHaveTextContent('5.500,00');
    expect(links[1]).toHaveTextContent('1.250,00');
    expect(within(strip()).getByRole('link', { name: 'Kelola pantauan' })).toHaveAttribute('href', '/app/watchlists');
    expect(strip()).toHaveTextContent('Pantauan');
  });

  it('the change is a dash with "Perubahan belum tersedia" for a screen reader; no percentage and no arrow is drawn (an item has no previous close)', () => {
    show();
    const links = within(strip()).getAllByRole('link', { name: /DEMO/ });
    for (const link of links) {
      expect(within(link).getByText('Perubahan belum tersedia')).toBeInTheDocument();
      expect(link.textContent).not.toMatch(/%|▲|▼|\+|\u2212/);
    }
  });

  it('each price says when it was observed, for a screen reader; "real-time" is never said', () => {
    show();
    expect(strip().textContent).toMatch(/per 10 Des 2026, 14\.05 WIB/);
    expect(strip().textContent).not.toMatch(/real-?time|langsung|live/i);
  });

  it('a stale quote says "Data lama"; a suspended instrument says so; a missing price is a dash with "Belum tersedia", never zero', () => {
    show(ready([item({ stale: true }), item({ id: 2, symbol: 'DEMO-B', last: null, observedAt: null }), item({ id: 3, symbol: 'DEMO-C', suspended: 'Dihentikan' })]));
    const [a, b, c] = within(strip()).getAllByRole('link', { name: /DEMO/ });
    expect(within(a).getByText('Data lama')).toBeInTheDocument();
    expect(within(b).getByText('Belum tersedia')).toBeInTheDocument();
    expect(b.textContent).not.toMatch(/0,00/);
    expect(within(c).getByText('Dihentikan')).toBeInTheDocument();
  });

  it('instruments beyond the ones drawn are counted, not hidden silently', () => {
    show(ready([item()], 7));
    expect(within(strip()).getByText('dan 7 lainnya')).toBeInTheDocument();
  });

  it('the link of every item is a real link with a 44 px target, and keyboard Tab reaches each in order, then "Kelola pantauan"', async () => {
    const user = userEvent.setup();
    show();
    const links = within(strip()).getAllByRole('link');
    for (const link of links) expect(link.className).toMatch(/min-h-11/);
    for (const link of links) {
      await user.tab();
      expect(link).toHaveFocus();
    }
  });

  it('the list can scroll sideways by itself (many instruments) without widening the page, and nothing moves on its own: no animation, no marquee', () => {
    const { container } = show();
    expect(within(strip()).getByRole('list').className).toMatch(/overflow-x-auto/);
    // REGRESSION (found in the browser at 768, 390 and 320 px): the sr-only texts inside are absolute; a scroll container that is not positioned does not clip them and the page grew sideways.
    expect(within(strip()).getByRole('list').className).toMatch(/\brelative\b/);
    expect(container.innerHTML).not.toMatch(/animate-|marquee|transition-transform|autoplay/);
  });

  it('loading: a status message in the strip\'s own height; no instrument, no price', () => {
    show({ status: 'loading', data: null });
    expect(within(strip()).getByRole('status')).toHaveTextContent('Memuat pantauan…');
    expect(strip().textContent).not.toMatch(/DEMO-|\d|%/);
    expect(within(strip()).getByRole('link', { name: 'Kelola pantauan' })).toBeInTheDocument();
  });

  it('error: a safe sentence (never the server text) and one retry, which is a real 44 px button', async () => {
    const retry = vi.fn();
    show({ status: 'error', data: null, error: Object.assign(new Error('raw server text'), { status: 500 }), retry });
    expect(within(strip()).getByText('Pantauan belum dapat dimuat.')).toBeInTheDocument();
    expect(strip().textContent).not.toMatch(/raw server text/);
    const button = within(strip()).getByRole('button', { name: 'Coba lagi' });
    expect(button.className).toMatch(/min-h-11/);
    await userEvent.setup().click(button);
    expect(retry).toHaveBeenCalledOnce();
  });

  it('a retry that is on the wire disables its button (no second request from a double click)', () => {
    show({ status: 'error', data: null, error: new Error('x'), retry: vi.fn(), retrying: true });
    expect(within(strip()).getByRole('button', { name: 'Coba lagi' })).toBeDisabled();
  });

  it('empty: says so, shows nothing invented, and still offers "Kelola pantauan"', () => {
    show({ status: 'empty', data: null });
    expect(within(strip()).getByText('Belum ada saham di pantauan.')).toBeInTheDocument();
    expect(within(strip()).queryByRole('list')).not.toBeInTheDocument();
    expect(within(strip()).getByRole('link', { name: 'Kelola pantauan' })).toBeInTheDocument();
  });

  it('writes nothing: no form, no input, no add or remove button; fetches nothing; stores nothing', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { container } = show();
    expect(container.querySelectorAll('form, input, select, textarea')).toHaveLength(0);
    expect(within(strip()).queryByRole('button')).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
