// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { DRAFT_LEGAL_TEXT } from '../../mocks/data/legalText.js';
import { apiPath, errorResponse } from '../../mocks/http.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests } from '../../stores/useAuthStore.js';
import { setupMockServer } from '../../test/mockServer.js';
import { renderApp } from '../../test/routerHelpers.jsx';

setupMockServer();
afterEach(() => resetAuthStoreForTests());
const FIRST = { timeout: 5000 };

describe('/terms and /privacy', () => {
  it.each([['/terms', DRAFT_LEGAL_TEXT.terms.id], ['/privacy', DRAFT_LEGAL_TEXT.privacy.id]])('%s shows every section of the text the server sends, without a session and without a token', async (path, document) => {
    let authorization;
    server.events.on('request:start', ({ request }) => { if (request.url.endsWith('/legal')) authorization = request.headers.get('authorization'); });
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: document.title }, FIRST)).toBeInTheDocument();
    for (const section of document.sections) expect(screen.getByText(section.text)).toBeInTheDocument();
    expect(authorization).toBeNull();
  });

  it('says so when no text is approved yet', async () => {
    server.use(http.get(apiPath('/legal'), () => errorResponse({ status: 404, code: 'LEGAL_TEXT_NOT_PUBLISHED', message: 'x' })));
    renderApp('/terms');
    expect(await screen.findByText(/belum/i, {}, FIRST)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Coba lagi' })).toBeNull();
  });

  it.each([
    ['a busy server', () => errorResponse({ status: 503, code: 'DATABASE_BUSY', message: 'x' })],
    ['the 404 page of a gateway', () => HttpResponse.html('<h1>404</h1>', { status: 404 })],
  ])('a text that can not be loaded (%s) is an error with a retry, never "not published"', async (_name, answer) => {
    server.use(http.get(apiPath('/legal'), answer, { once: true }));
    renderApp('/privacy');
    await userEvent.click(await screen.findByRole('button', { name: 'Coba lagi' }, FIRST));
    expect(await screen.findByRole('heading', { level: 1, name: DRAFT_LEGAL_TEXT.privacy.id.title }, FIRST)).toBeInTheDocument();
  });
});
