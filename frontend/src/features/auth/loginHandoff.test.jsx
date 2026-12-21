// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../../app/providers.jsx';
import { AppRoutes } from '../../app/routes.jsx';
import { resetAuthMock } from '../../mocks/auth/index.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { setupMockServer } from '../../test/mockServer.js';

/** What /login does with the handoff of /register (Batch 18b): reads it once, shows it, and clears it from the history entry. */
setupMockServer();
const FIRST_RENDER_WAIT = { timeout: 5000 };

const seen = { state: undefined };
function StateProbe() {
  const { state } = useLocation();
  useEffect(() => {
    seen.state = state;
  }, [state]);
  return null;
}

beforeEach(() => {
  resetAuthStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  resetAuthMock({ now: Date.now() });
  useAuthStore.getState().markAnonymous();
  seen.state = undefined;
});
afterEach(() => {
  resetAuthStoreForTests();
  vi.unstubAllEnvs();
});

function openLogin(state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
      <StateProbe />
    </MemoryRouter>,
  );
}

describe('the sign-in page after /register', () => {
  it('fills the username, shows the notice, and clears the state from the history entry', async () => {
    openLogin({ registered: true, username: 'budi.sim_01' });
    expect(await screen.findByText('Akun Anda sudah dibuat.', {}, FIRST_RENDER_WAIT)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nama pengguna/)).toHaveValue('budi.sim_01');
    await waitFor(() => expect(seen.state).toBeNull());
    expect(screen.getByText('Akun Anda sudah dibuat.')).toBeInTheDocument(); // what was read stays on screen while the user types
  });

  it('a username that is not a valid username is dropped (it is text from the history entry); the notice still shows', async () => {
    openLogin({ registered: true, username: '<img src=x onerror=alert(1)>' });
    await screen.findByRole('heading', { level: 1, name: 'Masuk' }, FIRST_RENDER_WAIT);
    expect(screen.getByLabelText(/^Nama pengguna/)).toHaveValue('');
    expect(screen.getByText('Akun Anda sudah dibuat.')).toBeInTheDocument(); // a valid flag with a bad name still gives the notice, never the name
    expect(document.body.textContent).not.toContain('onerror');
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it.each([undefined, null, 'x', { other: 1 }, { registered: 'yes' }])('without a handoff (%j) the page is the plain sign-in page', async (state) => {
    openLogin(state);
    await screen.findByRole('heading', { level: 1, name: 'Masuk' }, FIRST_RENDER_WAIT);
    expect(screen.queryByText('Akun Anda sudah dibuat.')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Nama pengguna/)).toHaveValue('');
  });
});
