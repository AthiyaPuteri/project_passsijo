import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AppProviders } from '../app/providers.jsx';
import { AppRoutes } from '../app/routes.jsx';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { sessionOf } from './authFixtures.js';
import { LocationProbe } from './LocationProbe.jsx';

/**
 * Render the real route tree at `path`, inside a MemoryRouter (the app itself uses BrowserRouter).
 * `user` null/omitted: the auth store stays in its initial state ("checking"). With a user, the session is set the
 * way the auth batch will set it. Tests only: nothing in the application does this.
 */
export function renderApp(path, { user = null, status } = {}) {
  resetAuthStoreForTests();
  if (user) useAuthStore.getState().setSession(sessionOf(user));
  if (status === 'anonymous') useAuthStore.getState().markAnonymous();
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
      <LocationProbe />
    </MemoryRouter>,
  );
}

export const currentLocation = () => screen.getByTestId('location').textContent;
