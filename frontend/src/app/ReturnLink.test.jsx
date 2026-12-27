// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as mockAuth from '../mocks/auth/index.js';
import { resetAuthStoreForTests } from '../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../stores/useWorkspaceStore.js';
import { CUSTOMER } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { currentLocation, renderApp } from '../test/routerHelpers.jsx';

/** The link at the top of a detail page gives the list back as it was left (the "Order" link: pages/ordersRoute.test.jsx). */
setupMockServer();
const reset = () => { resetAuthStoreForTests(); resetWorkspaceStoreForTests(); vi.unstubAllEnvs(); };
beforeEach(() => { reset(); vi.stubEnv('VITE_API_MODE', 'mock'); mockAuth.resetAuthMock({ now: Date.now() }); });
afterEach(reset);

const WAIT = { timeout: 5000 };
const at = (address) => waitFor(() => expect(currentLocation()).toBe(address), WAIT);
const crumb = (name) => waitFor(() => within(screen.getByRole('navigation', { name: 'Jalur halaman' })).getByRole('link', { name }), WAIT);
const linkTo = (address) => waitFor(() => {
  const link = within(screen.getByRole('main')).getAllByRole('link').find((item) => item.getAttribute('href') === address);
  expect(link).toBeDefined();
  return link;
}, WAIT);

it('"Riset" gives the filtered list back, also after an older version of the document was read', async () => {
  const user = userEvent.setup();
  renderApp('/app/research?symbol=BNSA', { user: CUSTOMER });
  await user.click(await linkTo('/app/research/103'));
  await user.click(await linkTo('/app/research/103?version=1'));
  await at('/app/research/103?version=1');
  await user.click(await crumb('Riset'));
  await at('/app/research?symbol=BNSA');
});

it('"Bantuan" gives the page of the list back', async () => {
  const user = userEvent.setup();
  renderApp('/app/support?page=1', { user: CUSTOMER });
  await user.click(await linkTo('/app/support/1'));
  await at('/app/support/1');
  await user.click(await crumb('Bantuan'));
  await at('/app/support?page=1');
});

it('"Komunitas" gives the filtered feed back, also after page 2 of the replies', async () => {
  const user = userEvent.setup();
  const { router } = renderApp(['/app/community?scope=following', { pathname: '/app/community/posts/203', state: { list: '/app/community' } }], { user: CUSTOMER });
  await user.click(await screen.findByRole('button', { name: 'Berikutnya' }, WAIT));
  await at('/app/community/posts/203?page=2');
  expect(router.state.location.state).toEqual({ list: '/app/community', steps: 2 });
  await user.click(await crumb('Komunitas'));
  await at('/app/community?scope=following');
});

it('"Komunitas" still gives the feed back after the form to change my post was closed', async () => {
  const user = userEvent.setup();
  renderApp(['/app/community?scope=following', { pathname: '/app/community/posts/204', search: '?edit=1', state: { list: '/app/community' } }], { user: CUSTOMER });
  await user.click(await screen.findByRole('button', { name: 'Batal' }, WAIT));
  await at('/app/community/posts/204');
  await user.click(await crumb('Komunitas'));
  await at('/app/community?scope=following');
});

it('a page that was opened in another way gets a plain link', async () => {
  renderApp('/app/support/1', { user: CUSTOMER });
  await userEvent.setup().click(await crumb('Bantuan'));
  await at('/app/support');
});
