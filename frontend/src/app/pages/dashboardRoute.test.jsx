// @vitest-environment jsdom
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { setupMockServer } from '../../test/mockServer.js';
import { CUSTOMER, STAFF, SYSTEM_USER } from '../../test/authFixtures.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';

setupMockServer();

afterEach(() => {
  resetAuthStoreForTests();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** The first wait of a test file is the COLD render of the whole Beranda (Batch 13d follow-up, F-26). Measured in a plain full run (24 workers, no extra load): 766, 806 and 1027 ms, against the 1000 ms default of findBy*, so the default has no margin. This one wait alone gets 3000 ms (about 3x the worst measured time, and under the 5 s test limit); it still awaits the same text, so a real failure still fails. Other waits keep the default. */
const FIRST_RENDER_WAIT = { timeout: 3000 };

/** The Beranda with its data (the mock API answered the reads the links come from). */
const dashboard = async () => {
  await screen.findByText('Rp10.494.128,00', {}, FIRST_RENDER_WAIT);
  await screen.findByText('Membaca order limit: kapan order Anda terisi');
  await screen.findByText(/Nadia P\./);
};

describe('/app, the customer Beranda (Batch 9a/9b), behind the route guard', () => {
  it('a signed-in customer sees the Beranda inside the customer layout (header, strips and disclaimer are the layout\'s)', async () => {
    renderApp('/app', { user: CUSTOMER });
    await dashboard();
    expect(screen.getByRole('heading', { level: 1, name: 'Beranda' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navigasi utama' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Pantauan' })).toBeInTheDocument();
    expect(screen.getByText(/BIONS adalah tempat latihan investasi/)).toBeInTheDocument();
    expect(screen.getByText('Data contoh')).toBeInTheDocument(); // the mock-data badge of the layout (the data now comes from the mock API)
  });

  it('the title is there at once (before the data module loads): the page is never untitled', () => {
    renderApp('/app', { user: CUSTOMER });
    expect(screen.getByRole('heading', { level: 1, name: 'Beranda' })).toBeInTheDocument();
  });

  it('an anonymous visitor is sent to /login and sees none of it', async () => {
    renderApp('/app', { status: 'anonymous' });
    await waitFor(() => expect(currentLocation()).toMatch(/^\/login/));
    expect(screen.queryByText('Total ekuitas')).not.toBeInTheDocument();
    expect(screen.queryByText('Rp10.494.128,00')).not.toBeInTheDocument();
  });

  it('while the session is being checked nothing of the Beranda shows', () => {
    renderApp('/app');
    expect(screen.getByText('Memeriksa sesi…')).toBeInTheDocument();
    expect(screen.queryByText('Total ekuitas')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Beranda' })).not.toBeInTheDocument();
  });

  it.each([['staff', STAFF], ['system', SYSTEM_USER]])('%s is denied: no Beranda, no customer data', async (_name, user) => {
    renderApp('/app', { user });
    expect(await screen.findByRole('heading', { name: 'Anda tidak memiliki akses' })).toBeInTheDocument();
    expect(screen.queryByText('Total ekuitas')).not.toBeInTheDocument();
    expect(screen.queryByText('Rp10.494.128,00')).not.toBeInTheDocument();
  });

  it('after the session ends the Beranda goes away with the layout (no private figures left in the DOM)', async () => {
    renderApp('/app', { user: CUSTOMER });
    await dashboard();
    act(() => useAuthStore.getState().clearSession());
    await waitFor(() => expect(currentLocation()).toMatch(/^\/login/));
    expect(screen.queryByText('Rp10.494.128,00')).not.toBeInTheDocument();
    expect(screen.queryByText('Posisi saham')).not.toBeInTheDocument();
  });

  it('its links are router links: they move inside the app without a page load, to the routes that exist', async () => {
    const user = userEvent.setup();
    renderApp('/app', { user: CUSTOMER });
    await dashboard();
    await user.click(screen.getByRole('link', { name: 'Jelajahi pasar' }));
    expect(currentLocation()).toBe('/app/market');
    expect(screen.getByRole('heading', { level: 1, name: 'Pasar' })).toBeInTheDocument();
  });

  it('every link of the Beranda lands on a page of the app, never on "Halaman tidak ditemukan"', async () => {
    const user = userEvent.setup();
    const paths = ['/app/funding', '/app/portfolio', '/app/orders', '/app/research', '/app/community', '/app/research/101', '/app/community/posts/201'];
    for (const path of paths) {
      renderApp('/app', { user: CUSTOMER });
      await dashboard();
      const link = screen.getAllByRole('link').find((candidate) => candidate.getAttribute('href') === path);
      expect(link, path).toBeDefined();
      await user.click(link);
      expect(currentLocation()).toBe(path);
      expect(screen.queryByText(/tidak ditemukan/i)).not.toBeInTheDocument();
      resetAuthStoreForTests();
      document.body.innerHTML = '';
    }
  }, 20_000); // seven complete Beranda renders (each with its nine reads and the layout's Pantauan read) in one test: it took 3-5 s, i.e. the default limit of 5 s (a timeout seen in a full run, hunted down to this test: Batch 11b)

  it('reads only (GET), writes no storage, and sends nothing but the reads of the contract', async () => {
    const methods = [];
    const server = (await import('../../mocks/server.js')).server;
    const observe = ({ request }) => methods.push(request.method);
    server.events.on('request:start', observe);
    renderApp('/app', { user: CUSTOMER });
    await dashboard();
    server.events.removeListener('request:start', observe);
    expect(methods.length).toBeGreaterThan(0);
    expect(new Set(methods)).toEqual(new Set(['GET']));
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('shows no token, no session text and no identifier of the session', async () => {
    renderApp('/app', { user: CUSTOMER });
    await dashboard();
    const text = document.body.textContent;
    expect(text).not.toMatch(/test-only-token|Bearer|refresh|cookie|accessToken/i);
    expect(text).not.toContain(CUSTOMER.email);
  });

  it('the other customer pages are unchanged placeholders', async () => {
    renderApp('/app/market', { user: CUSTOMER });
    expect(screen.getByRole('heading', { level: 1, name: 'Pasar' })).toBeInTheDocument();
    expect(screen.queryByText('Total ekuitas')).not.toBeInTheDocument();
  });
});
