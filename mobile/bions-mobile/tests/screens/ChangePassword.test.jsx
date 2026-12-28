/** Ganti sandi: diperiksa dulu, sandi lama yang salah tidak mengeluarkan pengguna, dan jawaban yang hilang tidak disebut gagal. */
import { screen, userEvent } from '@testing-library/react-native';
import ChangePasswordScreen from '../../src/screens/ChangePasswordScreen';
import { useAuthStore } from '../../src/store/useAuthStore';
import { fakeServer } from './support/fakeServer';
import { renderInApp } from './support/renderInApp';

const OLD = 'Sandi lama saya-1';
const NEW = 'Sandi baru saya-2';

async function change(writes, { current = OLD, next = NEW } = {}) {
  const server = fakeServer({ reads: {}, writes });
  const user = userEvent.setup();
  await renderInApp(<ChangePasswordScreen navigation={{ goBack: () => {} }} />);
  await user.type(screen.getByLabelText('Sandi saat ini'), current);
  await user.type(screen.getByLabelText('Sandi baru'), next);
  await user.press(screen.getByRole('button', { name: 'Ganti sandi' }));
  return server;
}

beforeEach(() => useAuthStore.setState({ status: 'signedIn', accessToken: 'token', user: { userId: 7 } }));
afterEach(() => jest.restoreAllMocks());

test('berhasil: hanya dua isian yang dikirim, lalu formulirnya hilang', async () => {
  const server = await change([{ status: 204, body: null }]);
  expect(await screen.findByText('Sandi sudah diganti')).toBeOnTheScreen();
  expect(server.sent.map(({ path, body }) => [path, body])).toEqual([['/auth/password', { currentPassword: OLD, newPassword: NEW }]]);
  expect(screen.queryByLabelText('Sandi baru')).toBeNull();
  expect(useAuthStore.getState().status).toBe('signedIn');
});

test('sandi baru yang lemah tidak dikirim', async () => {
  const server = await change([], { next: 'pendek' });
  expect(await screen.findByText('Lengkapi syarat sandi di bawah')).toBeOnTheScreen();
  expect(server.sent).toHaveLength(0);
});

test('sandi saat ini salah: pesannya di kolom itu, dan pengguna tetap masuk', async () => {
  await change([{ status: 403, body: { error: { code: 'CURRENT_PASSWORD_WRONG', message: 'x' } } }]);
  expect(await screen.findByText('Sandi saat ini salah')).toBeOnTheScreen();
  expect(useAuthStore.getState().status).toBe('signedIn');
});

test('jawaban hilang: hasilnya belum pasti, bukan gagal', async () => {
  await change([new TypeError('putus')]);
  expect(await screen.findByText('Hasil belum pasti')).toBeOnTheScreen();
  expect(screen.queryByText('Sandi belum diganti')).toBeNull();
});
