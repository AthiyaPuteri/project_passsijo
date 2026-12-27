/** Rincian satu hari harga harus terlihat di layar, bukan hanya terdengar di pembaca layar. */
import { fireEvent, screen } from '@testing-library/react-native';
import PriceChart from '../../src/components/molecules/PriceChart';
import { chartPoints } from '../../src/utils/market';
import { renderInApp } from './support/renderInApp';

const day = (sessionDate, close) => ({ sessionDate, open: '5300.00', high: '5600.00', low: '5250.00', close, volume: 12000 });

it('memilih hari menampilkan tanggal, harga, dan volumenya di bawah grafik', async () => {
  const points = chartPoints([day('2026-12-21', '5400.00'), day('2026-12-22', '5500.00')]);
  await renderInApp(<PriceChart points={points} isLoading={false} accessibilityLabel="Grafik BNSA" />);
  expect(screen.getByText('Sentuh grafik untuk rincian sesi')).toBeOnTheScreen();

  await fireEvent(screen.getByLabelText('Grafik BNSA'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(screen.getByText(/^22 Des 2026: .*5\.500/)).toBeOnTheScreen();
  expect(screen.getByText(/5\.600.* · .*5\.250.* · .*12\.000/)).toBeOnTheScreen();
});
