/** Layar yang gagal digambar diganti pesan dan "Coba lagi", bukan app yang kosong. */
import { Text } from 'react-native';
import { screen, userEvent } from '@testing-library/react-native';
import ErrorBoundary from '../../src/components/molecules/ErrorBoundary';
import { renderInApp } from './support/renderInApp';

afterEach(() => jest.restoreAllMocks());

test('pesannya tampil, dan "Coba lagi" menggambar layarnya lagi', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  let isBroken = true;
  function Page() {
    if (isBroken) throw new Error('nilai tidak terduga');
    return <Text>Beranda</Text>;
  }
  await renderInApp(<ErrorBoundary><Page /></ErrorBoundary>);
  expect(screen.getByText('Layar ini tidak bisa ditampilkan')).toBeOnTheScreen();
  expect(screen.queryByText(/nilai tidak terduga/)).toBeNull();
  isBroken = false;
  await userEvent.setup().press(screen.getByRole('button', { name: 'Coba lagi' }));
  expect(await screen.findByText('Beranda')).toBeOnTheScreen();
});
