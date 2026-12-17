import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError, ERROR_CODES } from '../../services/appError.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { currentLocation, renderApp } from '../../test/routerHelpers.jsx';
import { LoginPage } from './LoginPage.jsx';

afterEach(() => resetAuthStoreForTests());

const show = (props) => render(<MemoryRouter><LoginPage {...props} /></MemoryRouter>);
const usernameBox = () => screen.getByLabelText(/Nama pengguna/);
const passwordBox = () => screen.getByLabelText(/^Sandi/);
const submit = () => screen.getByRole('button', { name: /Masuk|Memeriksa/ });
const fill = async (user, name = 'raka', pass = 'rahasia-123') => {
  await user.type(usernameBox(), name);
  await user.type(passwordBox(), pass);
};
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
};

describe('rendering (prototype "Masuk")', () => {
  it('shows the heading, the two fields, the submit button, the device note and the forgot-password block', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(screen.getByText('Pakai nama pengguna yang terdaftar di BIONS.')).toBeInTheDocument();
    expect(usernameBox()).toHaveAttribute('autocomplete', 'username');
    expect(passwordBox()).toHaveAttribute('type', 'password');
    expect(passwordBox()).toHaveAttribute('autocomplete', 'current-password');
    expect(submit()).toBeEnabled();
    expect(screen.getByText('Jika Anda masuk dari perangkat baru, kami akan meminta kode dari email.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Lupa sandi?' })).toBeInTheDocument();
    expect(screen.getByText(/Pemulihan akun mandiri belum tersedia/)).toBeInTheDocument();
  });

  it('shows the hero illustration with its text as the accessible name, and a decorative icon', () => {
    const { container } = show();
    const hero = screen.getByRole('img', { name: /Latihan investasi saham dengan uang virtual/ });
    expect(hero).toHaveAttribute('src', expect.stringContaining('assets/illustrations/masuk-panel.webp'));
    expect(container.querySelector('img[alt=""]')).toHaveAttribute('src', expect.stringContaining('candlestick-kecil.webp'));
  });
});

describe('the /login route', () => {
  it('renders the page inside the public layout without a session', () => {
    renderApp('/login');
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(usernameBox()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Daftar' })).toBeInTheDocument();
    expect(currentLocation()).toBe('/login');
  });

  it('a protected route without a session ends on the login screen and shows nothing private', () => {
    renderApp('/app/portfolio', { status: 'anonymous' });
    expect(currentLocation()).toBe(`/login?next=${encodeURIComponent('/app/portfolio')}`);
    expect(screen.getByRole('heading', { level: 1, name: 'Masuk' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Navigasi utama' })).not.toBeInTheDocument();
  });
});

describe('inputs', () => {
  it('takes a username and a password', async () => {
    const user = userEvent.setup();
    show();
    await fill(user);
    expect(usernameBox()).toHaveValue('raka');
    expect(passwordBox()).toHaveValue('rahasia-123');
  });

  it('shows and hides the password with a toggle that tells its state', async () => {
    const user = userEvent.setup();
    show();
    await user.type(passwordBox(), 'rahasia-123');
    const toggle = screen.getByRole('button', { name: 'Tampilkan sandi' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(passwordBox()).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Sembunyikan sandi' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Sembunyikan sandi' }));
    expect(passwordBox()).toHaveAttribute('type', 'password');
    expect(passwordBox()).toHaveValue('rahasia-123');
  });
});

describe('required fields', () => {
  it('names both missing fields, focuses the first and does not call onSubmit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    show({ onSubmit });
    await user.click(submit());
    expect(screen.getByText('Nama pengguna wajib diisi.')).toBeInTheDocument();
    expect(screen.getByText('Sandi wajib diisi.')).toBeInTheDocument();
    expect(usernameBox()).toHaveAttribute('aria-invalid', 'true');
    expect(usernameBox()).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a blank username (spaces only) is missing, and a missing password focuses the password', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    show({ onSubmit });
    await user.type(usernameBox(), '   ');
    await user.click(submit());
    expect(usernameBox()).toHaveFocus();
    await user.clear(usernameBox());
    await user.type(usernameBox(), 'raka');
    await user.click(submit());
    expect(passwordBox()).toHaveFocus();
    expect(screen.queryByText('Nama pengguna wajib diisi.')).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('the message goes away when the user types in that field', async () => {
    const user = userEvent.setup();
    show({ onSubmit: vi.fn() });
    await user.click(submit());
    await user.type(usernameBox(), 'r');
    expect(screen.queryByText('Nama pengguna wajib diisi.')).not.toBeInTheDocument();
    expect(screen.getByText('Sandi wajib diisi.')).toBeInTheDocument();
  });
});

describe('without a connected sign-in service (Batch 8e-1)', () => {
  it('a valid form only shows a neutral notice: no session, no request, the password is cleared', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    show();
    await fill(user);
    await user.click(submit());
    expect(screen.getByRole('status')).toHaveTextContent('Layanan masuk sedang disiapkan');
    expect(passwordBox()).toHaveValue('');
    expect(useAuthStore.getState().status).toBe('checking');
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('navigation', { name: 'Navigasi utama' })).not.toBeInTheDocument();
  });
});

describe('loading', () => {
  it('shows the busy state once, ignores a second submit, and returns to normal after the parent finishes', async () => {
    const user = userEvent.setup();
    const work = deferred();
    const onSubmit = vi.fn(() => work.promise);
    show({ onSubmit });
    await fill(user);
    await user.click(submit());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ username: 'raka', password: 'rahasia-123' });
    expect(onSubmit.mock.calls[0][0].signal).toBeInstanceOf(AbortSignal);
    expect(screen.getByRole('button', { name: /Memeriksa/ })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Sedang memeriksa nama pengguna dan sandi Anda. Tunggu sebentar.')).toBeInTheDocument();
    await user.type(passwordBox(), '{Enter}');
    await user.click(screen.getByRole('button', { name: /Memeriksa/ }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(async () => work.resolve());
    expect(screen.getByRole('button', { name: 'Masuk' })).not.toHaveAttribute('aria-busy');
  });

  it('aborts the attempt when the page goes away and does not touch the unmounted page', async () => {
    const user = userEvent.setup();
    const work = deferred();
    let signal;
    const { unmount } = show({ onSubmit: (input) => { signal = input.signal; return work.promise; } });
    await fill(user);
    await user.click(submit());
    unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => work.reject(new AppError('x', { code: ERROR_CODES.REQUEST_ABORTED })));
  });
});

describe('error presentation', () => {
  const fail = async (error) => {
    const user = userEvent.setup();
    show({ onSubmit: () => Promise.reject(error) });
    await fill(user);
    await user.click(submit());
    return user;
  };

  it('wrong credentials: an alert in Indonesian, the password box marked, the focus on it, the server text never shown', async () => {
    await fail(new AppError('Invalid username or password (server text)', { code: 'INVALID_CREDENTIALS', status: 401 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nama pengguna atau sandi tidak cocok.');
    expect(screen.queryByText(/server text/)).not.toBeInTheDocument();
    expect(passwordBox()).toHaveAttribute('aria-invalid', 'true');
    expect(usernameBox()).not.toHaveAttribute('aria-invalid');
    expect(passwordBox()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled();
  });

  it('keeps what the user typed so they can correct it, and clears the alert when they edit', async () => {
    const user = await fail(new AppError('x', { code: 'INVALID_CREDENTIALS', status: 401 }));
    await screen.findByRole('alert');
    expect(usernameBox()).toHaveValue('raka');
    await user.type(passwordBox(), 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a network failure is described without blaming the credentials', async () => {
    await fail(new AppError('x', { code: ERROR_CODES.NETWORK_ERROR }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tidak dapat terhubung ke server');
    expect(passwordBox()).not.toHaveAttribute('aria-invalid');
  });

  it('an aborted attempt shows nothing', async () => {
    await fail(new AppError('x', { code: ERROR_CODES.REQUEST_ABORTED }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('too many attempts: a warning with the retry time, the button disabled, an extra hint; an edit does not lift an unfinished wait', async () => {
    const user = await fail(new AppError('x', { code: 'RATE_LIMITED', status: 429, retryAfterSeconds: 120 }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Terlalu banyak percobaan masuk\. Anda bisa mencoba lagi pukul \d{2}\.\d{2} WIB\./);
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled();
    expect(screen.getByText('Sambil menunggu, pastikan sandi yang Anda ketik sudah benar.')).toBeInTheDocument();
    await user.type(passwordBox(), 'x');
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled();
  });

  it('an edit after the wait is over lifts the block', async () => {
    const user = await fail(new AppError('x', { code: 'RATE_LIMITED', status: 429, retryAfterSeconds: 60 }));
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled();
    const later = Date.now() + 61_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    await user.type(passwordBox(), 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled();
  });

  it('too many attempts without a valid wait time still blocks nothing it can not time', async () => {
    await fail(new AppError('x', { code: 'RATE_LIMITED', status: 429 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Terlalu banyak percobaan masuk. Tunggu sebentar, lalu coba lagi.');
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled();
  });
});

describe('keyboard', () => {
  it('tabs through username, password, the toggle and the button, and Enter submits', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => Promise.resolve());
    show({ onSubmit });
    await user.tab();
    expect(usernameBox()).toHaveFocus();
    await user.keyboard('raka');
    await user.tab();
    expect(passwordBox()).toHaveFocus();
    await user.keyboard('rahasia-123');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Tampilkan sandi' })).toHaveFocus();
    await user.tab();
    expect(submit()).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Tampilkan sandi' }));
    await user.type(passwordBox(), '{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('the toggle works with Space and the form is one labelled region', async () => {
    const user = userEvent.setup();
    show();
    screen.getByRole('button', { name: 'Tampilkan sandi' }).focus();
    await user.keyboard(' ');
    expect(passwordBox()).toHaveAttribute('type', 'text');
    expect(screen.getByRole('region', { name: 'Masuk' })).toBeInTheDocument();
  });
});

describe('notice before the screen (prototype s33)', () => {
  it('shows the title and the detail above the fields, as a status, and nothing without a notice', () => {
    const { unmount } = show();
    expect(screen.queryByText('Anda sudah keluar.')).not.toBeInTheDocument();
    unmount();
    show({ notice: { tone: 'info', title: 'Anda sudah keluar.', detail: 'Order yang sudah dikirim tetap berjalan.' } });
    const notice = screen.getByText('Anda sudah keluar.').closest('[role="status"]');
    expect(notice).toHaveTextContent('Order yang sudah dikirim tetap berjalan.');
    expect(notice.compareDocumentPosition(usernameBox()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a notice without a detail shows only the title, and the form stays usable', () => {
    show({ notice: { tone: 'warning', title: 'Sesi Anda berakhir.' } });
    expect(screen.getByText('Sesi Anda berakhir.')).toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });
});

