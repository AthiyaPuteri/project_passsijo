/** Gerakan yang membawa arti: titik asal layar, arah pindah, dan tanda yang bergeser. Tanpa gerakan bila pengguna memintanya. */
import { StyleSheet, Text } from 'react-native';
import { act, renderHook, screen, userEvent } from '@testing-library/react-native';
import Loading from '../../src/components/atoms/Loading';
import PressFace from '../../src/components/atoms/PressFace';
import SegmentedControl from '../../src/components/molecules/SegmentedControl';
import StockSummary from '../../src/components/molecules/StockSummary';
import { useWay } from '../../src/hooks/useWay';
import GrowScreen from '../../src/navigation/GrowScreen';
import { rememberPress } from '../../src/utils/pressPoint';
import { renderInApp } from './support/renderInApp';

// Versi tiruan library ini meneruskan gaya gerakannya, jadi bisa diperiksa.
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
let mockReduced = false;
jest.mock('../../src/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduced }));

const styleAround = (text) => StyleSheet.flatten(screen.getByText(text).parent.props.style);

afterEach(() => {
  mockReduced = false;
  jest.restoreAllMocks();
});

test('layar membesar dari titik yang ditekan; tanpa sentuhan baru, dari tengah', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(5000);
  rememberPress({ nativeEvent: { pageX: 40, pageY: 600 } });
  const view = await renderInApp(<GrowScreen><Text>Detail</Text></GrowScreen>);
  expect(styleAround('Detail')).toMatchObject({ transformOrigin: [40, 600, 0], animationName: { from: { transform: [{ scale: 0.9 }] } } });
  await view.unmount();
  now.mockReturnValue(6000);
  await renderInApp(<GrowScreen><Text>Detail</Text></GrowScreen>);
  expect(styleAround('Detail').transformOrigin).toBeUndefined();
});

test('pengguna yang mengurangi gerakan melihat isinya langsung', async () => {
  mockReduced = true;
  await renderInApp(
    <GrowScreen>
      <Text>Detail</Text>
      <Loading><Text>Memuat</Text></Loading>
    </GrowScreen>,
  );
  expect(styleAround('Detail').animationName).toBeUndefined();
  expect(screen.getByText('Memuat').parent.props.exiting).toBeUndefined();
});

test('arah: maju dari kanan, mundur dari kiri, dan diam selama belum pindah', async () => {
  const { result, rerender } = await renderHook(({ index }) => useWay(index), { initialProps: { index: 0 } });
  expect(result.current).toBeNull();
  await rerender({ index: 2 });
  expect(result.current).toBe('next');
  await rerender({ index: 1 });
  expect(result.current).toBe('prev');
});

test('latar segmen berada di pilihan yang aktif setelah ukurannya diketahui', async () => {
  const items = [{ key: 'a', label: 'Satu' }, { key: 'b', label: 'Dua' }];
  await renderInApp(<SegmentedControl label="Pilihan" items={items} value="b" onChange={() => {}} />);
  const isPainted = () => StyleSheet.flatten(screen.getByRole('radio', { name: 'Dua' }).props.style).backgroundColor !== undefined;
  expect(isPainted()).toBe(true);
  await act(async () => {
    screen.getByRole('radio', { name: 'Dua' }).props.onLayout({ nativeEvent: { layout: { x: 104, y: 4, width: 100, height: 40 } } });
  });
  expect(isPainted()).toBe(false);
  expect(StyleSheet.flatten(screen.getByLabelText('Pilihan').children[0].props.style)).toMatchObject({
    width: 100,
    transform: [{ translateX: 104 }, { translateY: 4 }],
  });
});

test('tombol tetap menjalankan aksinya, dan tidak saat dimatikan', async () => {
  const onPress = jest.fn();
  const user = userEvent.setup();
  const view = await renderInApp(<PressFace accessibilityRole="button" onPress={onPress}><Text>Kirim</Text></PressFace>);
  await user.press(screen.getByRole('button'));
  expect(onPress).toHaveBeenCalledTimes(1);
  await view.unmount();
  await renderInApp(<PressFace accessibilityRole="button" disabled onPress={onPress}><Text>Kirim</Text></PressFace>);
  await user.press(screen.getByRole('button'));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test('harga yang masih dimuat tampil sebagai kerangka; "Belum tersedia" hanya bila memang tidak ada', async () => {
  const summary = (isLoading) => (
    <StockSummary symbol="BNSA" name="Bank" session={null} lastPrice={null} change={null} observedAt={null} isLoading={isLoading} isOld={false} />
  );
  const view = await renderInApp(summary(true));
  expect(screen.queryByText('Belum tersedia')).toBeNull();
  expect(screen.getByLabelText('Memuat…')).toBeTruthy();
  await view.unmount();
  await renderInApp(summary(false));
  expect(screen.getByText('Belum tersedia')).toBeTruthy();
  expect(screen.queryByLabelText('Memuat…')).toBeNull();
});
