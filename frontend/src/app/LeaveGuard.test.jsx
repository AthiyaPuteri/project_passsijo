// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTransferForTests } from '../features/funding/useTransfer.js';
import { resetOrderSubmissionForTests } from '../features/ticket/useOrderSubmission.js';
import * as mockAuth from '../mocks/auth/index.js';
import { resetCommunity } from '../mocks/communityState.js';
import { recordConsentFor } from '../mocks/consentState.js';
import { server } from '../mocks/server.js';
import { resetSupportMock, resolveSupportCaseFor } from '../mocks/supportState.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { resetWorkspaceStoreForTests } from '../stores/useWorkspaceStore.js';
import { CUSTOMER } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { currentLocation, renderApp } from '../test/routerHelpers.jsx';

/** What holds back the back button, a link and a reload (LeaveGuard.jsx, hooks/leaveGuard.js), on the real pages. */
setupMockServer();
beforeEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetOrderSubmissionForTests();
  resetTransferForTests();
  resetCommunity();
  resetSupportMock();
  sessionStorage.clear();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
});
afterEach(() => {
  resetAuthStoreForTests();
  resetWorkspaceStoreForTests();
  resetCommunity();
  sessionStorage.clear();
  vi.unstubAllEnvs();
});

const SLOW = { timeout: 4000 };
const link = (name) => screen.getAllByRole('link', { name })[0];
const reloadAsks = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
/** Holds the first answer to one kind of request until `answer()`, then the demo server gives it. */
function hold(method, path) {
  const seen = [];
  let answer;
  const gate = new Promise((resolve) => { answer = resolve; });
  server.use(http[method](`*/api/v1${path}`, async () => {
    seen.push(path);
    if (seen.length === 1) await gate;
  }));
  return { seen, answer: () => act(async () => answer()) };
}
/** Opens a page from another one, so there is somewhere to go back to. */
async function goTo(path, from = '/app/orders') {
  const user = userEvent.setup();
  const { router } = renderApp(from, { user: CUSTOMER });
  await act(() => router.navigate(path));
  return { user, back: () => act(() => router.navigate(-1)), go: (to) => act(() => router.navigate(to)) };
}

/** A new customer at the risk questionnaire, coming from the terms. */
async function questionnaire() {
  const person = mockAuth.createRegisteredUser({ username: 'budi.sim_01', email: 'budi@example.test', password: 'synthetic-test-password-one' });
  recordConsentFor(person.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
  const { token } = mockAuth.issueAccessToken(mockAuth.createSession({ userId: person.userId, mfaVerified: true }).sessionId);
  const { router } = renderApp(['/terms', '/onboarding'], { user: { ...mockAuth.toUserResponse(person), staffRoles: [] }, accessToken: token });
  await screen.findByText('Pertanyaan 1 dari 5', {}, SLOW);
  return { user: userEvent.setup(), router, answers: () => within(screen.getByRole('main')).getAllByRole('radio') };
}

describe('the back button', () => {
  it('closes the review of an order first and keeps the ticket; it waits while the order is sent; after that it leaves the page', async () => {
    vi.stubEnv('VITE_ENABLE_ORDER_SUBMISSION', 'true');
    const { answer } = hold('post', '/orders');
    const { user, back } = await goTo('/app/market/1');
    const lots = await screen.findByRole('textbox', { name: /^Jumlah \(lot\)/ }, SLOW);
    await waitFor(() => expect(lots).toBeEnabled(), SLOW);
    await user.type(screen.getByRole('textbox', { name: /^Harga/ }), '5.500');
    await user.type(lots, '5');
    await user.click(screen.getByRole('button', { name: 'Tinjau order beli' }));
    await screen.findByRole('dialog', { name: 'Tinjau order beli' });
    await back();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/app/market/1');
    expect(lots).toHaveValue('5');

    await user.click(screen.getByRole('button', { name: 'Tinjau order beli' }));
    await user.click(await screen.findByRole('checkbox', { name: /^Saya setuju/ }));
    await user.click(screen.getByRole('button', { name: 'Kirim order beli' }));
    const sending = await screen.findByRole('dialog', { name: /Mengirim order/ });
    expect(within(sending).queryByRole('button')).toBeNull();
    await back();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: /Mengirim order/ })).toBeInTheDocument();
    expect(reloadAsks()).toBe(true);
    await answer();
    await screen.findByRole('dialog', { name: 'Order diterima untuk diproses' });
    expect(reloadAsks()).toBe(false);
    await back();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/app/market/1');
    expect(lots).toHaveValue(''); // the order that was sent is not in the form any more
    await back();
    await waitFor(() => expect(currentLocation()).toBe('/app/orders'));
  });

  it('goes to the previous question of the risk profile, with its answer', async () => {
    const { user, router, answers } = await questionnaire();
    expect(reloadAsks()).toBe(false);
    await user.click(answers()[1]);
    await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    await screen.findByText('Pertanyaan 2 dari 5');
    expect(reloadAsks()).toBe(true);
    await act(() => router.navigate(-1));
    await screen.findByText('Pertanyaan 1 dari 5');
    expect(answers()[1]).toBeChecked();
    expect(currentLocation()).toBe('/onboarding');
    await act(() => router.navigate(-1));
    await waitFor(() => expect(currentLocation()).toBe('/terms'));
  });
});

describe('text that was not sent', () => {
  it('a changed post: closing its popup or going back asks; "Lanjut menulis" keeps it, "Buang" closes it, and the feed is in the history once', async () => {
    const { user, back } = await goTo('/app/community');
    await user.click(await screen.findByRole('button', { name: 'Pilihan untuk postingan nomor 204' }, SLOW));
    await user.click(screen.getByRole('button', { name: 'Edit postingan nomor 204' }));
    const text = await within(await screen.findByRole('dialog', { name: 'Edit postingan' })).findByRole('textbox', { name: /Isi postingan/ });
    expect(reloadAsks()).toBe(false);
    await user.type(text, ' Tambahan.');
    expect(reloadAsks()).toBe(true);
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Lanjut menulis' }));
    expect(text.value).toMatch(/ Tambahan\.$/);
    await back();
    const question = await screen.findByRole('dialog', { name: 'Buang perubahan?' });
    await back(); // once more: stay
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(text).toBeInTheDocument();
    await back();
    await user.click(await screen.findByRole('button', { name: 'Buang' }));
    await waitFor(() => expect(currentLocation()).toBe('/app/community'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe(''); // both dialogs went at once: the page scrolls again
    await back();
    await waitFor(() => expect(currentLocation()).toBe('/app/orders'));
  });

  it('a question for support is kept: leaving asks once, and coming back without typing does not ask again', async () => {
    const { user } = await goTo('/app/support');
    await user.type(await screen.findByRole('textbox', { name: /Pesan/ }, SLOW), 'Kas saya');
    await user.click(link('Pasar'));
    await user.click(await screen.findByRole('button', { name: 'Tinggalkan' }));
    await waitFor(() => expect(currentLocation()).toBe('/app/market'));
    expect(reloadAsks()).toBe(false);
  });

  it('the edit form of a page asks when back closes it, and its own "Batal" does not; a popup over it closes without asking about it', async () => {
    const { user, back, go } = await goTo('/app/profile');
    await go('/app/profile?edit=1');
    const name = await screen.findByRole('textbox', { name: /Nama/ }, SLOW);
    await user.type(name, 'XYZ');
    await user.click((await screen.findAllByRole('button', { name: /^Balas postingan/ }, SLOW))[0]);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(name.value).toMatch(/XYZ$/);
    await back();
    await user.click(await screen.findByRole('button', { name: 'Lanjut menulis' }));
    expect(name.value).toMatch(/XYZ$/);
    await user.click(screen.getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(name).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(currentLocation()).toBe('/app/profile');
  });

  it('the skip link makes no history entry, so back still asks after it', async () => {
    const { user, back } = await goTo('/app/support');
    await user.type(await screen.findByRole('textbox', { name: /Pesan/ }, SLOW), 'Kas saya');
    const before = history.length;
    await user.click(screen.getByRole('link', { name: 'Lewati ke konten' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect([history.length, window.location.hash]).toEqual([before, '']);
    await back();
    expect(await screen.findByRole('dialog', { name: 'Tinggalkan halaman ini?' })).toBeInTheDocument();
  });

  it('a post without an answer comes back with the warning that it may already be there', async () => {
    const { user, go } = await goTo('/app/community');
    const text = () => screen.findByRole('textbox', { name: /Isi/ }, SLOW);
    await user.type(await text(), 'Satu');
    server.use(http.post('*/api/v1/posts', () => HttpResponse.json({}, { status: 502 }), { once: true }));
    await user.click(screen.getByRole('button', { name: 'Posting' }));
    await screen.findByText(/Belum pasti/);
    await user.click(link('Pasar'));
    await user.click(await screen.findByRole('button', { name: 'Tinggalkan' }));
    await go('/app/community');
    expect(await text()).toHaveValue('Satu');
    expect(screen.getByText(/Belum pasti/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Posting' }));
    await waitFor(() => expect(screen.queryByText(/Belum pasti/)).toBeNull());
    await waitFor(async () => expect(await text()).toHaveValue(''));
    await go('/app/market');
    await go('/app/community');
    expect(await text()).toHaveValue('');
    expect(screen.queryByText(/Belum pasti/)).toBeNull();
  });

  it('a support reply without an answer comes back with its warning; a case that was finished meanwhile asks nothing: there is no form to go on in', async () => {
    const { user, go } = await goTo('/app/support/2');
    const text = () => screen.findByRole('textbox', { name: /Balasan/ }, SLOW);
    await user.type(await text(), 'Terima kasih');
    server.use(http.post('*/api/v1/support/cases/2/messages', () => HttpResponse.json({}, { status: 502 }), { once: true }));
    await user.click(screen.getByRole('button', { name: 'Kirim balasan' }));
    const warning = (await within(screen.getByRole('form', { name: 'Balas' })).findByText(/Belum/)).textContent;
    await go('/app/market');
    await user.click(await screen.findByRole('button', { name: 'Tinggalkan' }));
    await go('/app/support/2');
    expect(await text()).toHaveValue('Terima kasih');
    expect(within(screen.getByRole('form', { name: 'Balas' })).getByText(/Belum/).textContent.slice(0, 20)).toBe(warning.slice(0, 20));
    resolveSupportCaseFor(CUSTOMER.userId, 2, 'Selesai');
    await user.click(screen.getByRole('button', { name: 'Kirim balasan' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Balasan/ })).toBeNull());
    expect(reloadAsks()).toBe(false);
    await user.click(link('Pasar'));
    await waitFor(() => expect(currentLocation()).toBe('/app/market'));
  });

  it('a session that ends while it is asked takes the question away', async () => {
    const { user } = await goTo('/app/support');
    await user.type(await screen.findByRole('textbox', { name: /Pesan/ }, SLOW), 'Kas saya');
    await user.click(link('Pasar'));
    await screen.findByRole('dialog', { name: 'Tinggalkan halaman ini?' });
    act(() => useAuthStore.getState().endSession('SESSION_ENDED', useAuthStore.getState().generation));
    const notice = await screen.findByRole('alertdialog');
    expect(screen.queryByRole('dialog', { name: 'Tinggalkan halaman ini?' })).toBeNull();
    expect(notice.closest('[inert]')).toBeNull();
  });

  it('a session that ended is not held back', async () => {
    const { user } = await goTo('/app/support');
    await user.type(await screen.findByRole('textbox', { name: /Pesan/ }, SLOW), 'Kas saya');
    act(() => useAuthStore.getState().markAnonymous());
    await waitFor(() => expect(currentLocation()).toBe('/login'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('while something is being sent', () => {
  const waits = () => screen.findByRole('dialog', { name: 'Masih dikirim' });

  it('a post: a link says to wait, that goes away with the answer, and it is posted once; words typed meanwhile are kept', async () => {
    const { user, go } = await goTo('/app/community');
    const text = () => screen.findByRole('textbox', { name: /Isi/ }, SLOW);
    await user.type(await text(), 'Satu');
    const { seen, answer } = hold('post', '/posts');
    await user.click(screen.getByRole('button', { name: 'Posting' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    await user.click(link('Pasar'));
    await user.click(within(await waits()).getByRole('button', { name: 'Oke' }));
    await user.type(await text(), ' dan dua');
    await user.click(link('Pasar'));
    await waits();
    expect(currentLocation()).toBe('/app/community');
    await answer();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await text()).toHaveValue('Satu dan dua');
    await user.click(link('Pasar'));
    await user.click(await screen.findByRole('button', { name: 'Tinggalkan' }));
    await waitFor(() => expect(currentLocation()).toBe('/app/market'));
    await go('/app/community');
    expect(await text()).toHaveValue('Satu dan dua');
    expect(seen).toHaveLength(1);
  });

  it('a changed post: its popup waits for the answer, also when that comes while it says so, then closes once', async () => {
    const { user, back } = await goTo('/app/community');
    await user.click(await screen.findByRole('button', { name: 'Pilihan untuk postingan nomor 204' }, SLOW));
    await user.click(screen.getByRole('button', { name: 'Edit postingan nomor 204' }));
    const popup = await screen.findByRole('dialog', { name: 'Edit postingan' });
    await user.type(await within(popup).findByRole('textbox', { name: /Isi postingan/ }), ' Tambahan.');
    const { seen, answer } = hold('put', '/posts/204');
    await user.click(within(popup).getByRole('button', { name: 'Simpan perubahan' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    await user.type(within(popup).getByRole('textbox', { name: /Isi postingan/ }), ' Lagi.');
    expect(within(popup).getByRole('textbox', { name: /Isi postingan/ }).value).toMatch(/ Tambahan\.$/); // the form is about to close: it takes no more words
    await user.keyboard('{Escape}');
    await waits();
    await back(); // once more: stay
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Masih dikirim' })).toBeNull());
    expect(popup).toBeInTheDocument();
    await back();
    await waits();
    await answer();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Perubahan tersimpan')).toBeInTheDocument();
    expect(currentLocation()).toBe('/app/community');
  });

  it('a reply, while the post above it is changed: the popup stays the same one, so the answer clears its box', async () => {
    const { user } = await goTo('/app/community?balasan=204');
    await user.click(await screen.findByRole('button', { name: /^Balas sebagai/ }, SLOW));
    const box = screen.getByRole('textbox', { name: /Isi balasan|Balasan/ });
    await user.type(box, 'Balasan saya');
    const { seen, answer } = hold('post', '/posts/204/replies');
    await user.click(screen.getByRole('button', { name: 'Kirim balasan' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    const post = screen.getByRole('dialog');
    await user.click(within(post).getByRole('button', { name: 'Pilihan untuk postingan nomor 204' }));
    await user.click(within(post).getByRole('button', { name: 'Edit postingan nomor 204' }));
    const edit = await screen.findByRole('dialog', { name: 'Edit postingan' });
    await user.type(await within(edit).findByRole('textbox', { name: /Isi postingan/ }), ' Tambahan.');
    await user.click(within(edit).getByRole('button', { name: 'Simpan perubahan' }));
    await waitFor(() => expect(edit).not.toBeInTheDocument());
    expect(await within(post).findByText(/ Tambahan\.$/)).toBeInTheDocument();
    await answer();
    await waitFor(() => expect(box).toHaveValue(''));
    expect(await within(post).findByText('Balasan saya')).toBeInTheDocument();
  });

  it('a profile: it is saving until the page shows it, so nothing asks about what is already saved', async () => {
    const { user, go } = await goTo('/app/profile');
    await go('/app/profile?edit=1');
    const name = await screen.findByRole('textbox', { name: /Nama/ }, SLOW);
    await user.type(name, ' XYZ');
    const { seen, answer } = hold('get', '/me/profile');
    await user.click(screen.getByRole('button', { name: /Simpan/ }));
    await waitFor(() => expect(seen).toHaveLength(1));
    await user.type(name, ' Lagi');
    expect(name.value).toMatch(/ XYZ$/);
    await user.click(link('Pasar'));
    await waits();
    await answer();
    await waitFor(() => expect(name).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(currentLocation()).toBe('/app/profile');
  });

  it('the risk answers', async () => {
    const { user, answers } = await questionnaire();
    for (let step = 1; step <= 5; step += 1) {
      await screen.findByText(`Pertanyaan ${step} dari 5`);
      await user.click(answers()[1]);
      if (step < 5) await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    }
    const { seen, answer } = hold('post', '/risk-assessments');
    await user.click(screen.getByRole('button', { name: 'Kirim jawaban' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    await user.click(screen.getAllByRole('link', { name: /BIONS/ })[0]);
    await waits();
    expect(currentLocation()).toBe('/onboarding');
    await answer();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a support reply: it can not be left, and is sent once', async () => {
    const { user } = await goTo('/app/support/2');
    const text = await screen.findByRole('textbox', { name: /Balasan|Pesan/ }, SLOW);
    await user.type(text, 'Terima kasih');
    const { seen, answer } = hold('post', '/support/cases/2/messages');
    await user.click(screen.getByRole('button', { name: 'Kirim balasan' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    await user.click(link('Pasar'));
    await waits();
    await answer();
    await waitFor(() => expect(text).toHaveValue(''));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(link('Pasar'));
    await waitFor(() => expect(currentLocation()).toBe('/app/market'));
    expect(seen).toHaveLength(1);
  });

  it('a transfer without an answer: closing the tab asks, because the note of it goes with the tab; sending it again holds the page too', async () => {
    vi.stubEnv('VITE_ENABLE_TRANSFERS', 'true');
    const { user, go } = await goTo('/app/funding');
    const amount = await screen.findByRole('textbox', { name: /Jumlah/ }, SLOW);
    await waitFor(() => expect(amount).toBeEnabled(), SLOW);
    await user.type(amount, '250.000');
    server.use(http.post('*/transfers', () => HttpResponse.json({}, { status: 502 }), { once: true }));
    await user.click(screen.getByRole('button', { name: 'Tinjau tambah dana' }));
    await user.click(screen.getByRole('checkbox', { name: /^Saya setuju/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Tambah dana virtual' }));
    const again = await screen.findByRole('button', { name: 'Kirim ulang' });
    await user.click(link('Pasar'));
    await waitFor(() => expect(currentLocation()).toBe('/app/market'));
    expect(reloadAsks()).toBe(true); // its key would be lost, and the same amount sent twice
    await go('/app/funding');
    expect(again).not.toBeInTheDocument();
    const { seen, answer } = hold('post', '/accounts/:accountId/transfers');
    await user.click(await screen.findByRole('button', { name: 'Kirim ulang' }));
    await waitFor(() => expect(seen).toHaveLength(1));
    await user.click(link('Pasar'));
    await waits();
    await answer();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/app/funding');
    expect(reloadAsks()).toBe(false);
  });
});
