import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from '../../services/appError.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';
import { VerifyDevicePage } from './VerifyDevicePage.jsx';

afterEach(() => {
  resetAuthStoreForTests();
  vi.restoreAllMocks();
});

const challenge = (extra = {}) => ({
  challengeId: 'a'.repeat(43),
  purpose: 'NEW_DEVICE_SIGN_IN',
  method: 'EMAIL',
  sentTo: 'ra****@contoh.id',
  expiresAt: '2099-01-01T00:00:00Z',
  attemptsLeft: 5,
  ...extra,
});

const show = (props = {}) => render(<VerifyDevicePage challenge={challenge()} {...props} />);
const boxes = () => screen.getAllByLabelText(/^Digit \d dari 6$/);
const submit = () => screen.getByRole('button', { name: /Verifikasi|Memeriksa/ });
const values = () => boxes().map((box) => box.value).join('');
const apiError = (code, status, values2) => new AppError('server text that must not be shown', {
  code, status, details: { fieldErrors: [], values: values2 ?? {} },
});
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
};

describe('rendering (prototype s5)', () => {
  it('shows the heading, the explanation with the masked address, six boxes, the hint and the button', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Masukkan kode dari email' })).toBeInTheDocument();
    expect(screen.getByText(/Anda masuk dari perangkat baru\./)).toHaveTextContent('Kami mengirim kode 6 digit ke ra****@contoh.id.');
    expect(screen.getByRole('group', { name: /Kode verifikasi/ })).toBeInTheDocument();
    expect(boxes()).toHaveLength(6);
    expect(boxes()[0]).toHaveAttribute('autocomplete', 'one-time-code');
    expect(boxes()[0]).toHaveAttribute('inputmode', 'numeric');
    expect(screen.getByText('Jangan bagikan kode ini ke siapa pun, termasuk tim BIONS.')).toBeInTheDocument();
    expect(submit()).toBeEnabled();
    expect(screen.getByText('Sisa percobaan: 5.')).toBeInTheDocument();
    expect(screen.getByText(/Tidak bisa membuka email ini\?/)).toBeInTheDocument();
  });

  it('words a staff challenge differently', () => {
    show({ challenge: challenge({ purpose: 'STAFF_SIGN_IN' }) });
    expect(screen.getByText(/Akun staf memerlukan kode dari email/)).toBeInTheDocument();
  });

  it('"Hubungi Bantuan" is plain text, not a link (no public support route yet)', () => {
    show();
    expect(screen.queryByRole('link', { name: 'Hubungi Bantuan' })).not.toBeInTheDocument();
  });
});

describe('route /verify-device', () => {
  it('without a challenge it shows the safe "can not continue" screen and a way back to login', async () => {
    const user = userEvent.setup();
    renderApp('/verify-device', { status: 'anonymous' });
    expect(screen.getByRole('heading', { level: 1, name: 'Verifikasi tidak dapat dilanjutkan' })).toBeInTheDocument();
    expect(screen.getByText('Verifikasi tidak dapat dilanjutkan. Silakan masuk kembali untuk mendapatkan kode verifikasi baru.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Digit 1/)).not.toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('anonymous');
    await user.click(screen.getByRole('link', { name: 'Kembali ke halaman masuk' }));
    expect(currentLocation()).toBe('/login');
  });

  it('shows the challenge the store holds, in the public layout with "Ganti akun"', async () => {
    const user = userEvent.setup();
    renderApp('/verify-device');
    act(() => useAuthStore.getState().requireVerification(challenge()));
    expect(await screen.findByRole('heading', { level: 1, name: 'Masukkan kode dari email' })).toBeInTheDocument();
    expect(screen.getByText('Bukan akun Anda?')).toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('verificationRequired');
    await user.click(screen.getByRole('link', { name: 'Ganti akun' }));
    expect(currentLocation()).toBe('/login');
  });

  it('a status other than verificationRequired never shows a stale challenge', () => {
    renderApp('/verify-device', { status: 'anonymous' });
    expect(useAuthStore.getState().challenge).toBeNull();
    expect(screen.queryByLabelText(/^Digit 1/)).not.toBeInTheDocument();
  });

  it('no private content and no session without a challenge or code', () => {
    renderApp('/verify-device');
    expect(screen.queryByRole('navigation', { name: 'Navigasi utama' })).not.toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});

describe('code entry', () => {
  it('typing a digit moves to the next box; non-digits are ignored', async () => {
    const user = userEvent.setup();
    show();
    await user.click(boxes()[0]);
    await user.keyboard('4a8');
    expect(values()).toBe('48');
    expect(boxes()[2]).toHaveFocus();
  });

  it('pasting a whole code fills all boxes', async () => {
    const user = userEvent.setup();
    show();
    await user.click(boxes()[0]);
    await user.paste('482 193');
    expect(values()).toBe('482193');
    expect(boxes()[5]).toHaveFocus();
  });

  it('pasting a whole code into a later box still fills from the first box', async () => {
    const user = userEvent.setup();
    show();
    await user.click(boxes()[3]);
    await user.paste('482193');
    expect(values()).toBe('482193');
  });

  it('autofill of the whole code into the first box spreads it', async () => {
    const user = userEvent.setup();
    show();
    await user.type(boxes()[0], '482193');
    expect(values()).toBe('482193');
  });

  it('Backspace on an empty box clears the previous one and moves back', async () => {
    const user = userEvent.setup();
    show();
    await user.click(boxes()[0]);
    await user.keyboard('482');
    expect(boxes()[3]).toHaveFocus();
    await user.keyboard('{Backspace}');
    expect(values()).toBe('48');
    expect(boxes()[2]).toHaveFocus();
  });

  it('Backspace on a filled box clears only that box', async () => {
    const user = userEvent.setup();
    show();
    await user.click(boxes()[0]);
    await user.keyboard('482');
    await user.click(boxes()[1]);
    await user.keyboard('{Backspace}');
    expect(values()).toBe('42');
  });

  it('the arrow keys move between boxes', async () => {
    const user = userEvent.setup();
    show();
    await user.click(boxes()[2]);
    await user.keyboard('{ArrowLeft}');
    expect(boxes()[1]).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(boxes()[3]).toHaveFocus();
  });

  it('typing over a filled box replaces its digit', async () => {
    const user = userEvent.setup();
    show();
    await user.click(boxes()[0]);
    await user.keyboard('4');
    await user.click(boxes()[0]);
    await user.keyboard('9');
    expect(values()).toBe('9');
  });
});

describe('validation', () => {
  it('an empty code is refused with a message and the focus goes to the first box', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    show({ onSubmit });
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('Kode verifikasi wajib diisi.');
    expect(boxes()[0]).toHaveFocus();
    expect(boxes()[0]).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a short code is refused and the typed digits stay', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    show({ onSubmit });
    await user.click(boxes()[0]);
    await user.keyboard('482');
    await user.click(submit());
    expect(screen.getByRole('alert')).toHaveTextContent('Kode verifikasi terdiri dari 6 digit angka.');
    expect(values()).toBe('482');
    expect(boxes()[3]).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('editing clears the message', async () => {
    const user = userEvent.setup();
    show({ onSubmit: vi.fn() });
    await user.click(submit());
    await user.click(boxes()[0]);
    await user.keyboard('4');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('submitting', () => {
  it('sends the challenge id, the code and an AbortSignal, and nothing else', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    show({ onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(Object.keys(onSubmit.mock.calls[0][0]).sort()).toEqual(['challengeId', 'code', 'signal']);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ challengeId: 'a'.repeat(43), code: '482193' });
    expect(onSubmit.mock.calls[0][0].signal).toBeInstanceOf(AbortSignal);
  });

  it('Enter in a box submits', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    show({ onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows a busy state while waiting and sends only once', async () => {
    const user = userEvent.setup();
    const wait = deferred();
    const onSubmit = vi.fn(() => wait.promise);
    show({ onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    await user.click(submit());
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(submit()).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Sedang memeriksa kode Anda. Tunggu sebentar.')).toBeInTheDocument();
    expect(boxes()[0]).toHaveAttribute('readonly');
    await act(async () => wait.resolve());
    await waitFor(() => expect(submit()).not.toHaveAttribute('aria-busy'));
  });

  it('aborts the request when the page goes away', async () => {
    const user = userEvent.setup();
    let signal;
    const onSubmit = vi.fn((input) => { signal = input.signal; return new Promise(() => {}); });
    const { unmount } = show({ onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('without a handler it only says the service is being prepared: no request, no session', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    show();
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    expect(screen.getByRole('status', { name: '' })).toBeDefined();
    expect(screen.getByText(/Layanan verifikasi sedang disiapkan/)).toBeInTheDocument();
    expect(values()).toBe('');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe('checking');
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});

describe('failures (prototype s7)', () => {
  const failWith = async (error) => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(error);
    show({ onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    return user;
  };

  it('a wrong code: safe message, remaining attempts, the code stays, the boxes are marked', async () => {
    await failWith(apiError('CODE_INVALID', 401, { attemptsLeft: 3 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kode salah. Periksa kode di email Anda.');
    expect(screen.queryByText(/server text that must not be shown/)).not.toBeInTheDocument();
    expect(screen.getByText('Sisa percobaan: 3.')).toBeInTheDocument();
    expect(values()).toBe('482193');
    expect(boxes()[5]).toHaveFocus();
    for (const box of boxes()) expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(submit()).toBeEnabled();
  });

  it('a wrong code without attempts in the answer keeps the previous count', async () => {
    await failWith(apiError('CODE_INVALID', 401));
    expect(await screen.findByText('Sisa percobaan: 5.')).toBeInTheDocument();
  });

  it('editing after a wrong code clears the error', async () => {
    const user = await failWith(apiError('CODE_INVALID', 401, { attemptsLeft: 3 }));
    await screen.findByRole('alert');
    await user.click(boxes()[5]);
    await user.keyboard('1');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['TOO_MANY_ATTEMPTS', 'Terlalu banyak percobaan kode. Masuk lagi untuk meminta kode baru.'],
    ['CODE_EXPIRED', 'Kode sudah kedaluwarsa. Masuk lagi untuk meminta kode baru.'],
    ['CODE_CHALLENGE_ENDED', 'Langkah verifikasi sudah berakhir. Masuk lagi untuk melanjutkan.'],
    ['CODE_CHALLENGE_INVALID', 'Langkah verifikasi sudah berakhir. Masuk lagi untuk melanjutkan.'],
  ])('%s ends the code screen and offers a new sign-in', async (code, text) => {
    await failWith(apiError(code, 401));
    expect(await screen.findByRole('heading', { level: 1, name: 'Verifikasi tidak dapat dilanjutkan' })).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kembali ke halaman masuk' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText(/^Digit 1/)).not.toBeInTheDocument();
  });

  it('a network failure keeps the code and offers another try', async () => {
    await failWith(new AppError('x', { code: ERROR_CODES.NETWORK_ERROR }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tidak dapat terhubung ke server.');
    expect(values()).toBe('482193');
    expect(boxes()[0]).not.toHaveAttribute('aria-invalid');
  });

  it('an aborted request shows nothing', async () => {
    await failWith(new AppError('x', { code: ERROR_CODES.REQUEST_ABORTED }));
    await waitFor(() => expect(submit()).not.toHaveAttribute('aria-busy'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a code that was never sent a second time: retry works after a failure', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValueOnce(new AppError('x', { code: ERROR_CODES.NETWORK_ERROR })).mockResolvedValue(undefined);
    show({ onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    await screen.findByRole('alert');
    await user.click(submit());
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });
});

describe('expired challenge', () => {
  it('an expired challenge is not sent: the screen says so and offers login', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    show({ challenge: challenge({ expiresAt: '2020-01-01T00:00:00Z' }), onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    expect(screen.getByRole('heading', { level: 1, name: 'Verifikasi tidak dapat dilanjutkan' })).toBeInTheDocument();
    expect(screen.getByText(/Kode sudah kedaluwarsa\. Silakan masuk kembali/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Kembali ke halaman masuk' })).toHaveAttribute('href', '/login');
  });

  it('the clock moving past the end between render and submit is caught at submit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const end = Date.parse('2030-01-01T00:00:10Z');
    const spy = vi.spyOn(Date, 'now').mockReturnValue(end - 5000);
    show({ challenge: challenge({ expiresAt: '2030-01-01T00:00:10Z' }), onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    spy.mockReturnValue(end + 1);
    await user.click(submit());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/Kode sudah kedaluwarsa/)).toBeInTheDocument();
  });
});

describe('privacy', () => {
  it('keeps no code in browser storage, the URL or the console, and no token appears', async () => {
    const user = userEvent.setup();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onSubmit = vi.fn().mockRejectedValue(apiError('CODE_INVALID', 401, { attemptsLeft: 4 }));
    show({ onSubmit });
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submit());
    await screen.findByRole('alert');
    expect(JSON.stringify({ ...localStorage })).not.toContain('482193');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('482193');
    expect(window.location.href).not.toContain('482193');
    expect(JSON.stringify([...log.mock.calls, ...error.mock.calls])).not.toContain('482193');
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});

describe('keyboard order', () => {
  it('tab goes through the six boxes, the button and the links', async () => {
    const user = userEvent.setup();
    show();
    await user.tab();
    for (let i = 0; i < 6; i += 1) {
      expect(boxes()[i]).toHaveFocus();
      await user.tab();
    }
    expect(submit()).toHaveFocus();
    await user.tab();
    expect(within(document.body).getByRole('link', { name: 'Masuk lagi' })).toHaveFocus();
  });
});
