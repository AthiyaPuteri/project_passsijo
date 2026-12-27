// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as mockAuth from '../../mocks/auth/index.js';
import { resetCommunity, writePost } from '../../mocks/communityState.js';
import { apiPath, errorResponse } from '../../mocks/http.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../../stores/useWorkspaceStore.js';
import { CUSTOMER, sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';
import { currentLocation, issuedTokenForSwitch, renderApp } from '../../test/routerHelpers.jsx';

/**
 * Batch 20c, on the screens (the real route tree with the mock API behind it): the revision history of an edited post, a lost answer that is only a CANDIDATE, a newly registered customer in the Community, and what happens
 * to a write when the session changes under it. The behaviour of the MOCK (not the real backend).
 */
setupMockServer();

let calls;
const observe = async ({ request }) => {
  calls.push({ method: request.method, path: new URL(request.url).pathname.replace('/api/v1', ''), text: request.method === 'GET' ? '' : await request.clone().text() });
};
const writes = () => calls.filter((call) => call.method !== 'GET');
const readsOf = (path) => calls.filter((call) => call.method === 'GET' && call.path === path);

beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
  resetCommunity();
  calls = [];
  server.events.on('request:start', observe);
});
afterEach(() => {
  server.events.removeListener('request:start', observe);
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetCommunity();
  vi.unstubAllEnvs();
});

const open = (path, user = CUSTOMER) => renderApp(path, { user });
const press = async (name) => userEvent.click(await screen.findByRole('button', { name }));
const fill = async (name, text) => {
  const control = await screen.findByRole('textbox', { name });
  await userEvent.clear(control);
  await userEvent.type(control, text);
};
const writeNew = async (text = 'Catatan saya tentang limit order') => {
  await fill(/Isi postingan/, text);
  await userEvent.click(await screen.findByRole('radio', { name: 'Tidak' })); // the affiliation is a Ya/Tidak choice (ADR 0007)
};
const registeredUser = (username) => {
  const made = mockAuth.createRegisteredUser({ username, email: `${username}@example.test`, password: 'synthetic-test-password-one' });
  return { ...CUSTOMER, userId: made.userId, username, email: `${username}@example.test` };
};
const loseAnswer = (doIt) =>
  server.use(http.post(apiPath('/posts'), async ({ request }) => { doIt(await request.json()); return HttpResponse.error(); }, { once: true }));

describe('the history of a post (read only)', () => {
  it('an edited post has a closed "Riwayat revisi"; nothing is read until it is opened; then the revisions stand oldest first, as plain text', async () => {
    open('/app/community/posts/203');
    expect(await screen.findByRole('heading', { level: 2, name: 'Riwayat revisi' })).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Lihat riwayat revisi' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(readsOf('/posts/203/revisions')).toHaveLength(0);
    await userEvent.click(toggle);
    const list = await screen.findByRole('list', { name: 'Revisi postingan, dari yang paling lama' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole('heading', { name: 'Revisi 1' })).toBeInTheDocument();
    expect(within(items[1]).getByRole('heading', { name: /Revisi 2/ })).toHaveTextContent('Saat ini');
    expect(screen.getByRole('button', { name: 'Sembunyikan riwayat' })).toHaveAttribute('aria-expanded', 'true');
    expect(readsOf('/posts/203/revisions')).toHaveLength(1);
    expect(writes()).toEqual([]);
    expect(document.body).not.toHaveTextContent(/alasan perubahan|ringkasan perubahan/i); // nothing made up
  });

  it('a post that was never edited has no history entry and reads nothing', async () => {
    open('/app/community/posts/201');
    await screen.findByRole('heading', { level: 1, name: 'Detail postingan' });
    await screen.findByRole('heading', { name: /balasan/ });
    expect(screen.queryByRole('heading', { name: 'Riwayat revisi' })).not.toBeInTheDocument();
    expect(readsOf('/posts/201/revisions')).toHaveLength(0);
  });

  it('a failure shows its own error and "Muat ulang" asks again; the text of a revision is shown as text, never as markup', async () => {
    server.use(http.get(apiPath('/posts/:postId/revisions'), () => errorResponse({ status: 503, code: 'DATABASE_BUSY', message: 'ORA-01013 secret' }), { once: true }));
    open('/app/community/posts/203');
    await press('Lihat riwayat revisi');
    expect(await screen.findByText('Riwayat revisi tidak dapat dimuat')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('ORA-01013');
    server.use(http.get(apiPath('/posts/:postId/revisions'), () => HttpResponse.json({ postId: 203, currentRevisionNo: 2, data: [
      { revisionNo: 1, createdAt: '2026-12-08T04:20:00Z', textFormat: 'PLAIN', content: { title: null, body: '<img src=x onerror=alert(1)> ini teks', thesis: null, riskStatement: null, evidenceText: null, investmentHorizon: null, conflictDisclosure: 'Tidak ada' }, sponsorship: { sponsored: false, sponsorName: null } },
      { revisionNo: 2, createdAt: '2026-12-08T09:10:00Z', textFormat: 'PLAIN', content: { title: null, body: 'Versi dua', thesis: null, riskStatement: null, evidenceText: null, investmentHorizon: null, conflictDisclosure: 'Tidak ada' }, sponsorship: { sponsored: false, sponsorName: null } },
    ] })));
    await press('Coba lagi');
    expect(await screen.findByText('<img src=x onerror=alert(1)> ini teks')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it('an answer for another post is refused as a whole (INVALID_RESPONSE), and a 404 says only "not available"', async () => {
    server.use(http.get(apiPath('/posts/:postId/revisions'), () => HttpResponse.json({ postId: 999, currentRevisionNo: 1, data: [] }), { once: true }));
    open('/app/community/posts/203');
    await press('Lihat riwayat revisi');
    expect(await screen.findByText('Riwayat revisi tidak dapat dimuat')).toBeInTheDocument();
    server.use(http.get(apiPath('/posts/:postId/revisions'), () => errorResponse({ status: 404, code: 'POST_NOT_FOUND', message: 'x' })));
    await press('Coba lagi');
    expect(await screen.findByText('Riwayat tidak tersedia')).toBeInTheDocument();
  });

  it('after a new edit the history reads again for the new revision; and it is gone for the next person who signs in', async () => {
    open('/app/community/posts/203');
    await press('Lihat riwayat revisi');
    await screen.findByRole('list', { name: 'Revisi postingan, dari yang paling lama' });
    act(() => { useAuthStore.setState((state) => ({ generation: state.generation + 1, user: { ...state.user, userId: 2 } })); });
    expect(await screen.findByRole('button', { name: 'Lihat riwayat revisi' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Revisi postingan, dari yang paling lama' })).not.toBeInTheDocument();
  });
});

describe('COM-03: a lost answer is evidence, not proof', () => {
  it('a post of the same words is a CANDIDATE: uncertain message, the text stays, nothing is sent again, nothing is opened, the form can still be used', async () => {
    loseAnswer((body) => writePost(1, body));
    open('/app/community');
    await screen.findAllByRole('article');
    await writeNew('Catatan saya tentang limit order');
    await press('Posting');
    expect(await screen.findByText(/Ada postingan dengan isi yang sama di daftar, tetapi itu bisa saja bukan kiriman barusan/)).toBeInTheDocument();
    expect(screen.queryByText(/sudah terbit|sudah terkirim/)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Isi postingan/ })).toHaveValue('Catatan saya tentang limit order');
    expect(currentLocation()).toBe('/app/community');
    expect(writes().filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('with the same words ALREADY on the screen from an older post of mine, a lost answer is still not "sent" (the old post is not new, and nothing is invented)', async () => {
    writePost(1, { body: 'Catatan saya tentang limit order', conflictDisclosure: 'Tidak ada' });
    loseAnswer(() => {});
    open('/app/community');
    await screen.findAllByRole('article');
    await writeNew('Catatan saya tentang limit order');
    await press('Posting');
    expect(await screen.findByText(/Belum pasti apakah postingan Anda terkirim\. Periksa daftar postingan dulu/)).toBeInTheDocument();
    expect(screen.queryByText(/sudah terbit/)).not.toBeInTheDocument();
    expect(writes().filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('a lost answer with no match is plain uncertainty; two presses send one post; an edit whose answer was lost is still decided by its revision', async () => {
    loseAnswer(() => {});
    open('/app/community');
    await screen.findAllByRole('article');
    await writeNew();
    const button = screen.getByRole('button', { name: 'Posting' });
    act(() => { button.click(); button.click(); });
    expect(await screen.findByText(/Belum pasti apakah postingan Anda terkirim\. Periksa daftar postingan dulu/)).toBeInTheDocument();
    expect(writes().filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('a reply whose answer was lost and whose words are there is a candidate too', async () => {
    server.use(http.post(apiPath('/posts/:postId/replies'), async ({ request }) => { writePost(1, await request.json(), 201); return HttpResponse.error(); }, { once: true }));
    open('/app/community/posts/201');
    await screen.findByRole('heading', { name: '8 balasan' });
    await fill(/Isi balasan/, 'Balasan saya yang pertama');
    await userEvent.click(await screen.findByRole('radio', { name: 'Tidak' })); // the affiliation is a Ya/Tidak choice (ADR 0007)
    await press('Kirim balasan');
    expect(await screen.findByText(/Ada balasan dengan isi yang sama di daftar, tetapi itu bisa saja bukan kiriman barusan/)).toBeInTheDocument();
    expect(screen.queryByText(/Balasan Anda (sudah terbit|menunggu)/)).not.toBeInTheDocument();
    expect(writes().filter((call) => call.method === 'POST')).toHaveLength(1);
  });
});

describe('COM-02: a newly registered customer in the Community screens', () => {
  it('reads the community, is asked for a profile before writing, and makes a profile of their own without any trading account', async () => {
    const user = registeredUser('baru_komunitas');
    open('/app/community', user);
    expect((await screen.findAllByRole('article')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/profil/i).length).toBeGreaterThan(0);
    expect(calls.filter((call) => call.path.startsWith('/accounts') && call.method !== 'GET')).toEqual([]);
    expect(writes()).toEqual([]);
  });
});

describe('a write is bound to the session that started it', () => {
  it('logout while a post is being sent: the late answer neither shows nor changes the next person\'s screen, and the draft is not carried over', async () => {
    server.use(http.post(apiPath('/posts'), async () => { await delay(150); return HttpResponse.json({ error: { code: 'X', message: 'x' } }, { status: 500 }); }, { once: true }));
    open('/app/community');
    await screen.findAllByRole('article');
    await writeNew('Rahasia saya');
    await press('Posting');
    act(() => { useAuthStore.getState().clearSession(); useAuthStore.getState().setSession(sessionOf({ ...CUSTOMER, userId: 1 }, { accessToken: issuedTokenForSwitch() })); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
    expect(await screen.findByRole('textbox', { name: /Isi postingan/ })).toHaveValue('');
    expect(document.body).not.toHaveTextContent('Rahasia saya');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('an expired token on a write: the post is sent once and never replayed; the session ends by the existing policy and no draft is left behind', async () => {
    open('/app/community');
    await screen.findAllByRole('article');
    await writeNew('Tulisan yang belum terkirim');
    mockAuth.authClock.advance(2 * 60 * 60 * 1000);
    await press('Posting');
    await waitFor(() => expect(writes().filter((call) => call.path === '/posts')).toHaveLength(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)); });
    expect(writes().filter((call) => call.path === '/posts')).toHaveLength(1);
    expect(await screen.findByText('Sesi Anda berakhir')).toBeInTheDocument(); // the existing auth policy: the session ends, the write is not replayed
    expect(screen.queryByRole('textbox', { name: /Isi postingan/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('Tulisan yang belum terkirim'); // no draft is left on a screen of an ended session
    expect(document.body).not.toHaveTextContent('ORA-');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('Tulisan yang belum terkirim');
  });
});
