import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../services/appError.js';
import { resetAuthStoreForTests } from '../../stores/useAuthStore.js';
import { LoginPage } from './LoginPage.jsx';
import { VerifyDevicePage } from './VerifyDevicePage.jsx';

afterEach(() => {
  resetAuthStoreForTests();
  vi.restoreAllMocks();
});

const css = readFileSync('src/styles/index.css', 'utf8');
const showLogin = (props) => render(<MemoryRouter><LoginPage {...props} /></MemoryRouter>);
const usernameBox = () => screen.getByLabelText(/Nama pengguna/);
const passwordBox = () => screen.getByLabelText(/^Sandi/);
const apiError = (code, status, extra = {}) => new AppError('server text that must not be shown', { code, status, details: { fieldErrors: [], values: extra.values ?? {} }, ...extra });
const challenge = (extra = {}) => ({ challengeId: 'a'.repeat(43), purpose: 'STAFF_SIGN_IN', method: 'EMAIL', sentTo: 'st****@contoh.id', expiresAt: '2099-01-01T00:00:00Z', attemptsLeft: 5, ...extra });
const showCode = (props = {}) => render(<VerifyDevicePage challenge={challenge()} context="staff" {...props} />);
const boxes = () => screen.getAllByLabelText(/^Digit \d dari 6$/);
const submitCode = () => screen.getByRole('button', { name: /Verifikasi|Memeriksa/ });

describe('LoginPage, Staff context (UX-1B.2)', () => {
  it('has the Staff card: heading, the username label (never "Email"), the Staff button and the Staff words', () => {
    showLogin({ context: 'staff' });
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk konsol staf' })).toBeInTheDocument();
    expect(screen.getByText('Pakai nama pengguna yang terdaftar sebagai staf BIONS.')).toBeInTheDocument();
    expect(usernameBox()).toHaveAttribute('autocomplete', 'username');
    expect(usernameBox()).toHaveAttribute('type', 'text');
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(passwordBox()).toHaveAttribute('type', 'password');
    const button = screen.getByRole('button', { name: 'Masuk' });
    expect(button).toHaveClass('bg-teal-deep', 'text-panel', 'min-h-11', 'focus-ring-offset');
    expect(button).toBeEnabled();
    expect(screen.getByText('Staf selalu diminta kode dari email setiap kali masuk, juga di perangkat yang sama.')).toBeInTheDocument();
    expect(screen.getByText('Pemulihan mandiri belum tersedia. Hubungi admin keamanan tim Anda.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument(); // no customer illustration
  });

  it('the default context is unchanged: heading, hero picture, customer words, the primary button', () => {
    showLogin({});
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Latihan investasi saham/ })).toBeInTheDocument();
    expect(screen.getByText('Pakai nama pengguna yang terdaftar di BIONS.')).toBeInTheDocument();
    expect(screen.getByText(/Pemulihan akun mandiri belum tersedia\. Hubungi Bantuan/)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Masuk' });
    expect(button).toHaveClass('bg-action');
    expect(button).not.toHaveClass('bg-teal-deep');
    showLogin({ context: 'something-else' }); // an unknown value is not the Staff look
    expect(screen.getAllByRole('heading', { level: 1, name: 'Masuk' })).toHaveLength(2);
  });

  it('sends exactly the same request as the default context: username, password and a signal, nothing else', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    showLogin({ context: 'staff', onSubmit });
    const user = userEvent.setup();
    await user.type(usernameBox(), 'sinta_ops');
    await user.type(passwordBox(), 'rahasia-123');
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(Object.keys(onSubmit.mock.calls[0][0]).sort()).toEqual(['password', 'signal', 'username']);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ username: 'sinta_ops', password: 'rahasia-123' });
  });

  it('refused credentials: the same generic words as the default context, an orange ribbon, the password marked, the typed text kept', async () => {
    const texts = [];
    for (const context of ['default', 'staff']) {
      const { unmount } = showLogin({ context, onSubmit: vi.fn().mockRejectedValue(apiError('INVALID_CREDENTIALS', 401)) });
      const user = userEvent.setup();
      await user.type(usernameBox(), 'siapa_saja');
      await user.type(passwordBox(), 'salah');
      await user.click(screen.getByRole('button', { name: 'Masuk' }));
      const alert = await screen.findByRole('alert');
      texts.push(alert.textContent);
      expect(alert).not.toHaveTextContent(/server text|staf|staff|ditemukan|terdaftar/i);
      expect(passwordBox()).toHaveAttribute('aria-invalid', 'true');
      expect(usernameBox()).toHaveValue('siapa_saja');
      if (context === 'staff') expect(alert).toHaveClass('bg-orange-soft', 'text-danger');
      unmount();
    }
    expect(texts[0]).toBe('Nama pengguna atau sandi tidak cocok.');
    expect(texts[1]).toBe(texts[0]);
  });

  it('too many attempts: a warning and a disabled button, with no retry of its own', async () => {
    const onSubmit = vi.fn().mockRejectedValue(apiError('RATE_LIMITED', 429, { retryAfterSeconds: 120 }));
    showLogin({ context: 'staff', onSubmit });
    const user = userEvent.setup();
    await user.type(usernameBox(), 'raka');
    await user.type(passwordBox(), 'rahasia-123');
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Terlalu banyak percobaan masuk. Anda bisa mencoba lagi pukul');
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('a network failure does not blame the credentials; while checking the button is busy and a second click sends nothing', async () => {
    let reject;
    const onSubmit = vi.fn(() => new Promise((_ok, no) => { reject = no; }));
    showLogin({ context: 'staff', onSubmit });
    const user = userEvent.setup();
    await user.type(usernameBox(), 'raka');
    await user.type(passwordBox(), 'rahasia-123');
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    const busy = screen.getByRole('button', { name: 'Memeriksa…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveClass('aria-busy:bg-disabled');
    await user.click(busy);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    reject(apiError('NETWORK_ERROR', undefined));
    expect(await screen.findByRole('alert')).toHaveTextContent(/terhubung|jaringan|server/i);
    expect(passwordBox()).not.toHaveAttribute('aria-invalid');
  });

  it('an empty form is refused locally with labelled field errors', async () => {
    const onSubmit = vi.fn();
    showLogin({ context: 'staff', onSubmit });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Masuk' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText('Nama pengguna wajib diisi.')).toBeInTheDocument();
    expect(usernameBox()).toHaveAttribute('aria-invalid', 'true');
    expect(usernameBox()).toHaveFocus();
  });

  it('shows a notice that came before the screen (for example "Anda sudah keluar")', () => {
    showLogin({ context: 'staff', notice: { tone: 'info', title: 'Anda sudah keluar.' } });
    expect(screen.getByText('Anda sudah keluar.').closest('[role="status"]')).not.toBeNull();
    expect(screen.getByText('Anda sudah keluar.')).toBeInTheDocument();
  });
});

describe('VerifyDevicePage, Staff context (UX-1B.2)', () => {
  it('has the Staff card, the same six boxes and the same words about who is asked, and NO resend of any kind', () => {
    showCode();
    expect(screen.getByRole('heading', { level: 1, name: 'Masukkan kode dari email' })).toBeInTheDocument();
    expect(screen.getByText(/Akun staf memerlukan kode dari email setiap kali masuk\./)).toHaveTextContent('Kami mengirim kode 6 digit ke st****@contoh.id.');
    expect(boxes()).toHaveLength(6);
    expect(submitCode()).toHaveClass('bg-teal-deep', 'focus-ring-offset');
    expect(screen.getByText('Sisa percobaan: 5.')).toBeInTheDocument();
    expect(screen.getByText('Jangan bagikan kode ini ke siapa pun, termasuk tim BIONS.')).toBeInTheDocument();
    expect(screen.getByText('Tidak menerima kode? Hubungi admin keamanan tim Anda.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /kirim ulang|resend|minta kode/i })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/kirim ulang|detik lagi|hitung mundur|\d+:\d{2}/i);
    const back = screen.getByRole('link', { name: 'Masuk lagi' });
    expect(back).toHaveAttribute('href', '/login');
  });

  it('"Masuk lagi" leads where the route says (it keeps the Staff look)', () => {
    showCode({ loginTo: '/login?next=%2Fstaff' });
    expect(screen.getByRole('link', { name: 'Masuk lagi' })).toHaveAttribute('href', '/login?next=%2Fstaff');
  });

  it('the default context keeps its words and its primary button', () => {
    render(<VerifyDevicePage challenge={challenge({ purpose: 'NEW_DEVICE_SIGN_IN' })} />);
    expect(submitCode()).toHaveClass('bg-action');
    expect(screen.getByText(/Tidak bisa membuka email ini\?/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Masuk lagi' })).toHaveAttribute('href', '/login');
  });

  it('a wrong code: the server count, an orange ribbon, boxes marked, the code kept, one attempt per submit', async () => {
    const onSubmit = vi.fn().mockRejectedValue(apiError('CODE_INVALID', 401, { values: { attemptsLeft: 4 } }));
    showCode({ onSubmit });
    const user = userEvent.setup();
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submitCode());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Kode salah. Periksa kode di email Anda.');
    expect(alert).toHaveClass('bg-orange-soft', 'text-danger');
    expect(screen.getByText('Sisa percobaan: 4.')).toBeInTheDocument();
    expect(boxes().map((box) => box.value).join('')).toBe('482193');
    for (const box of boxes()) expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(Object.keys(onSubmit.mock.calls[0][0]).sort()).toEqual(['challengeId', 'code', 'signal']);
  });

  it('while verifying the button is busy and sends once', async () => {
    const onSubmit = vi.fn(() => new Promise(() => {}));
    showCode({ onSubmit });
    const user = userEvent.setup();
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submitCode());
    const busy = screen.getByRole('button', { name: 'Memeriksa…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await user.click(busy);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Sedang memeriksa kode Anda. Tunggu sebentar.')).toBeInTheDocument();
  });

  it.each([
    ['CODE_EXPIRED', 401],
    ['TOO_MANY_ATTEMPTS', 429],
    ['CODE_CHALLENGE_ENDED', 409],
  ])('%s ends the code screen: "Verifikasi tidak dapat dilanjutkan" with the way back to the password step', async (code, status) => {
    const onSubmit = vi.fn().mockRejectedValue(apiError(code, status));
    showCode({ onSubmit, loginTo: '/login?next=%2Fstaff' });
    const user = userEvent.setup();
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submitCode());
    expect(await screen.findByRole('heading', { level: 1, name: 'Verifikasi tidak dapat dilanjutkan' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Masuk lagi' })).toHaveAttribute('href', '/login?next=%2Fstaff');
    expect(screen.queryAllByLabelText(/^Digit/)).toHaveLength(0);
    expect(screen.queryByText(/server text/)).not.toBeInTheDocument();
  });

  it('a challenge whose end has passed is not sent', async () => {
    const onSubmit = vi.fn();
    showCode({ onSubmit, challenge: challenge({ expiresAt: '2020-01-01T00:00:00Z' }) });
    const user = userEvent.setup();
    await user.click(boxes()[0]);
    await user.paste('482193');
    await user.click(submitCode());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByRole('heading', { level: 1, name: 'Verifikasi tidak dapat dilanjutkan' })).toBeInTheDocument();
  });

  it('without a challenge: the safe "can not continue" screen in the Staff look', () => {
    render(<VerifyDevicePage challenge={null} context="staff" loginTo="/login?next=%2Fstaff" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Verifikasi tidak dapat dilanjutkan' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Masuk lagi' })).toHaveAttribute('href', '/login?next=%2Fstaff');
  });
});

describe('Staff focus indicator (UX-1B.2)', () => {
  it('the two-tone ring has a white gap against the button and a 3px ring against the page', () => {
    expect(css).toMatch(/@utility focus-ring-offset\s*\{[^}]*box-shadow:\s*0 0 0 2px var\(--color-panel\),\s*0 0 0 5px var\(--color-primary\)/s);
  });
});
