/** Beli dari halaman saham sampai hasilnya: dua kali setuju, tidak bisa kembali saat mengirim, dan formulir tidak terbuka lagi. */
import { useState } from 'react';
import { Alert, AppState, Text } from 'react-native';
import { NavigationContainer, StackActions, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { queryClient } from '../../src/query/queryClient';
import OrderResultScreen from '../../src/screens/OrderResultScreen';
import ReviewOrderScreen from '../../src/screens/ReviewOrderScreen';
import { loadPendingOrder } from '../../src/services/pendingOrderStorage';
import { useAccountStore } from '../../src/store/useAccountStore';
import { useAuthStore } from '../../src/store/useAuthStore';
import { watchAndroidBack } from './support/androidBack';
import { fakeServer } from './support/fakeServer';
import { renderInApp } from './support/renderInApp';

// Geserannya butuh kode native. Yang diuji tombol "tanpa menggeser", yang memanggil fungsi kirim yang sama.
jest.mock('../../src/components/molecules/SlideToConfirm', () => () => null);

const Stack = createNativeStackNavigator();
const STOCK = { instrumentId: 5, symbol: 'BNSA' };
const AGREE = { name: 'Saya setuju membeli 2 lot BNSA dengan uang virtual' };
const DETAIL = { name: 'Lihat detail order' };
const SEND = { name: 'Konfirmasi: kirim order beli' };
const placed = {
  orderId: 88, status: 'OPEN', side: 'BUY', symbol: 'BNSA', quantity: 200, limitPrice: '5500.00', reservedCash: '1101650.00',
  createdAt: '2026-12-23T04:00:00.000Z',
};
const estimate = {
  grossValue: '1100000.00', estimatedFees: '1650.00', estimatedTotal: '1101650.00', firstStatus: 'OPEN',
  sessionDate: '2026-12-23', asOf: '2026-12-23T04:00:00.000Z', expiresAt: '2026-12-23T08:50:00.000Z',
};
let nav;
let forms = 0;

/** Persetujuan kedua (baru bisa dicentang setelah estimasinya datang), lalu kirim. */
async function agreeAndSend(user) {
  await user.press(await screen.findByRole('checkbox', { ...AGREE, disabled: false }));
  await user.press(screen.getByRole('button', SEND));
}

const Name = ({ route }) => <Text>{`layar ${route.name}`}</Text>;
/** Formulir dengan nomor instansinya, untuk membedakan formulir baru dari yang lama. */
const Form = ({ route }) => <Text>{`formulir ${route.params.symbol} ${useState(() => (forms += 1))[0]}`}</Text>;

/** Tumpukan yang sama dengan app: dari halaman saham (atau dari portofolio, tanpa halaman saham). */
function OrderFlow({ below }) {
  nav = useNavigationContainerRef();
  const review = {
    name: 'ReviewOrder',
    params: { side: 'BUY', ...STOCK, name: 'BNI', quantity: 200, limitPrice: '5500.00', lotSize: 100 },
  };
  const routes = [{ name: 'Main' }, ...below, { name: 'OrderForm', params: { side: 'BUY', ...STOCK } }, review];
  return (
    <NavigationContainer ref={nav} initialState={{ index: routes.length - 1, routes }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OrderForm" component={Form} />
        {['Main', 'StockDetail', 'OrderDetail'].map((name) => (
          <Stack.Screen key={name} name={name} component={Name} />
        ))}
        <Stack.Screen name="ReviewOrder" component={ReviewOrderScreen} />
        <Stack.Screen name="OrderResult" component={OrderResultScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const stack = () => nav.getRootState().routes.map((route) => route.name);

beforeEach(() => {
  AppState.currentState = 'active';
  useAuthStore.setState({ status: 'signedIn', user: { userId: 7 } });
  useAccountStore.setState({
    status: 'ready', activeAccountId: 1, activePaperRunId: 11, activeRunNumber: 1, accountLabel: 'Akun simulasi utama',
  });
});

afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

const reads = { '/orders/estimate': estimate, '/cash': { buyingPower: '5000000.00' } };

test('tanpa centang tidak ada yang terkirim', async () => {
  const server = fakeServer({ reads });
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={[{ name: 'StockDetail', params: STOCK }]} />);
  expect(await screen.findByText('Centang persetujuan di akhir rincian untuk mengirim')).toBeOnTheScreen();
  const send = screen.getByRole('button', SEND);
  expect(send).toBeDisabled();
  await user.press(send);
  await user.press(await screen.findByRole('checkbox', { ...AGREE, disabled: false }));
  expect(screen.getByRole('button', SEND)).toBeEnabled();
  await user.press(screen.getByRole('checkbox', AGREE));
  expect(screen.getByRole('button', SEND)).toBeDisabled();
  expect(server.sent).toHaveLength(0);
});

test.each([
  ['halaman saham', [{ name: 'StockDetail', params: STOCK }]],
  ['portofolio', []],
])('beli dari %s: kembali ditahan saat mengirim, lalu tidak membuka formulir lagi', async (_from, below) => {
  let answer;
  const server = fakeServer({ reads, writes: [{ status: 201, body: placed }] });
  const respond = globalThis.fetch.getMockImplementation();
  globalThis.fetch.mockImplementation(async (url, init) => {
    if (init.method !== 'GET') await new Promise((resolve) => (answer = resolve));
    return respond(url, init);
  });
  const pressBack = watchAndroidBack();
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={below} />);
  await agreeAndSend(user);

  await pressBack();
  expect(stack().at(-1)).toBe('ReviewOrder');
  await act(async () => answer());

  expect(await screen.findByRole('button', DETAIL)).toBeOnTheScreen();
  expect(server.sent).toHaveLength(1);
  await pressBack();
  expect(stack()).toEqual(['Main', 'StockDetail']);
});

test('tombol kirim yang ditekan dua kali sekaligus mengirim satu order', async () => {
  let answer;
  const server = fakeServer({ reads, writes: [{ status: 201, body: placed }] });
  const respond = globalThis.fetch.getMockImplementation();
  globalThis.fetch.mockImplementation(async (url, init) => {
    const reply = await respond(url, init); // dicatat dulu, jawabannya ditahan
    if (init.method !== 'GET') await new Promise((resolve) => (answer = resolve));
    return reply;
  });
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={[]} />);
  await user.press(await screen.findByRole('checkbox', { ...AGREE, disabled: false }));
  const { onClick } = screen.getByRole('button', SEND).props;
  // Dua tekanan sebelum layar sempat digambar ulang: tombolnya belum mati, hanya kunci di useGuardedSubmit yang menahan.
  await act(async () => {
    onClick({ persist: () => {} });
    onClick({ persist: () => {} });
  });
  await user.press(screen.getByRole('button', { name: 'Kirim order beli' }));
  expect(server.sent).toHaveLength(1);
  await act(async () => answer());
  expect(await screen.findByRole('button', DETAIL)).toBeOnTheScreen();
  expect(server.sent).toHaveLength(1);
});

test('run yang berganti saat Tinjau terbuka menggugurkan persetujuan walau totalnya sama', async () => {
  const server = fakeServer({ reads });
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={[]} />);
  await user.press(await screen.findByRole('checkbox', { ...AGREE, disabled: false }));
  expect(screen.getByRole('button', SEND)).toBeEnabled();
  await act(async () => useAccountStore.setState({ activePaperRunId: 12, activeRunNumber: 2 }));
  expect(await screen.findByRole('checkbox', { ...AGREE, disabled: false })).not.toBeChecked();
  expect(screen.getByRole('button', SEND)).toBeDisabled();
  expect(server.sent).toHaveLength(0);
});

test('sambungan putus: hasilnya belum pasti, lalu catatannya bisa dilepas setelah server ditanya lagi', async () => {
  jest.useFakeTimers();
  try {
    const answers = { ...reads };
    const server = fakeServer({ reads: answers, writes: [new TypeError('Network request failed')] });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderInApp(<OrderFlow below={[]} />);
    await agreeAndSend(user);
    expect(await screen.findByText('Hasil belum pasti')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Periksa status sekarang' })).toBeOnTheScreen();
    expect(screen.queryByText('Order simulasi diterima')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lepaskan catatan' })).toBeNull();
    expect((await loadPendingOrder(7)).idempotencyKey).toBe(server.sent[0].key);

    for (let check = 0; check < 3; check += 1) await act(async () => jest.advanceTimersByTimeAsync(5000)); // belum ada hasilnya
    expect(screen.getByRole('button', { name: 'Lihat semua order' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Lepaskan catatan' }));
    expect(alert).toHaveBeenLastCalledWith('Lepaskan catatan order ini?', expect.any(String), expect.any(Array));
    expect(await loadPendingOrder(7)).not.toBeNull(); // belum dijawab
    // Pemeriksaan otomatis berjalan terus di balik dialog: jawaban pengguna menunggunya, tidak hilang.
    const answer = fetch.getMockImplementation();
    let release;
    fetch.mockImplementationOnce((...request) => new Promise((resolve) => { release = () => resolve(answer(...request)); }));
    await act(async () => jest.advanceTimersByTimeAsync(5000));
    await act(async () => { alert.mock.lastCall[2].at(-1).onPress(); });
    expect(await loadPendingOrder(7)).not.toBeNull();
    await act(async () => release());
    await waitFor(() => expect(stack()).toEqual(['Main']));
    expect(await loadPendingOrder(7)).toBeNull();
    expect(server.sent).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});

test('"Ubah order" untuk order SEBELUMNYA membuka formulir baru, bukan formulir saham lain yang masih terisi', async () => {
  fakeServer({ reads: { ...reads, '/requests/key-a': { operation: 'PLACE_ORDER', idempotencyKey: 'key-a', outcome: 'REJECTED', httpStatus: 409, response: { error: { code: 'INSUFFICIENT_BUYING_POWER' } } } } });
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={[{ name: 'StockDetail', params: STOCK }]} />);
  const order = { accountId: 1, paperRunId: 11, instrumentId: 9, side: 'BUY', orderType: 'LIMIT', quantity: 100, limitPrice: '4000.00', timeInForce: 'DAY' };
  await act(async () => nav.dispatch(StackActions.replace('OrderResult', {
    result: 'blocked', error: null, order: null,
    intent: { idempotencyKey: 'key-a', userId: 7, order, symbol: 'BMDK', name: null, lotSize: 100, sentAt: '2026-12-23T04:00:00.000Z' },
  })));
  const before = forms;
  await user.press(await screen.findByRole('button', { name: 'Ubah order' }));
  expect(await screen.findByText(`formulir BMDK ${before + 1}`)).toBeOnTheScreen();
  expect(stack()).toEqual(['Main', 'StockDetail', 'OrderForm']);
});

/** Sesi yang sedang berjalan, dan harga terakhir seperti jawaban server. */
const around = (phase) => ({
  sessionDate: '2026-12-23', isTradingDay: true,
  phases: [{ startsAt: new Date(Date.now() - 3600000).toISOString(), endsAt: new Date(Date.now() + 3600000).toISOString(), acceptsOrders: true, ...phase }],
});
const quote = (isStale) => ({ lastPrice: '5500.00', observedAt: '2026-12-23T04:00:00.000Z', isStale, maxQuoteAgeSeconds: 15 });
const inMarket = ({ isStale, allowsMatching = true, firstStatus = 'PENDING_ACK' }) => ({
  ...reads, '/orders/estimate': { ...estimate, firstStatus }, '/quote': quote(isStale), '/sessions/today': around({ allowsMatching }),
});
const OLD = 'Harga terakhir sudah lama';

test('harga lama saat harga bergerak menahan order sampai diperbarui dan disetujui', async () => {
  const answers = inMarket({ isStale: true });
  const server = fakeServer({ reads: answers, writes: [{ status: 201, body: placed }] });
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={[]} />);
  expect(await screen.findByText(OLD)).toBeOnTheScreen();
  expect(screen.getByRole('checkbox', AGREE)).toBeDisabled();
  await user.press(screen.getByRole('button', SEND));
  expect(server.sent).toHaveLength(0);

  answers['/quote'] = quote(false);
  await user.press(screen.getByRole('button', { name: 'Perbarui harga' }));
  await agreeAndSend(user);
  expect(await screen.findByRole('button', DETAIL)).toBeOnTheScreen();
  expect(screen.queryByText(OLD)).toBeNull();
  expect(server.sent).toHaveLength(1);
});

test.each([
  ['saat istirahat', { allowsMatching: false }],
  ['untuk order yang masuk antrean', { firstStatus: 'QUEUED' }],
])('harga lama %s tidak menahan order', async (_when, market) => {
  const server = fakeServer({ reads: inMarket({ isStale: true, ...market }), writes: [{ status: 201, body: placed }] });
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={[]} />);
  await agreeAndSend(user);
  expect(await screen.findByRole('button', DETAIL)).toBeOnTheScreen();
  expect(server.sent).toHaveLength(1);
});

test('harga dari formulir yang sedang dimuat ulang menahan order tanpa peringatan', async () => {
  fakeServer({ reads: inMarket({ isStale: false }) });
  const respond = globalThis.fetch.getMockImplementation();
  let answer;
  globalThis.fetch.mockImplementation(async (url, init) => {
    if (String(url).endsWith('/quote')) await new Promise((resolve) => (answer = resolve));
    return respond(url, init);
  });
  queryClient.setQueryData([7, 'quote', 'quote:5'], quote(false), { updatedAt: Date.now() - 60000 });
  await renderInApp(<OrderFlow below={[]} />);
  expect(await screen.findByText('Memperbarui harga…')).toBeOnTheScreen();
  expect(screen.getByRole('checkbox', AGREE)).toBeDisabled();
  expect(screen.queryByText(OLD)).toBeNull();
  await act(async () => answer());
  expect(await screen.findByRole('checkbox', { ...AGREE, disabled: false })).toBeOnTheScreen();
});

test('harga yang menua selama Tinjau terbuka menggugurkan persetujuan', async () => {
  jest.useFakeTimers();
  try {
    const answers = inMarket({ isStale: false });
    fakeServer({ reads: answers });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderInApp(<OrderFlow below={[]} />);
    await user.press(await screen.findByRole('checkbox', { ...AGREE, disabled: false }));
    expect(screen.getByRole('button', SEND)).toBeEnabled();

    delete answers['/quote']; // pembaruan harga mulai gagal
    await act(async () => jest.advanceTimersByTimeAsync(6000)); // satu kegagalan belum membuat harganya lama
    expect(screen.getByRole('button', SEND)).toBeEnabled();
    await act(async () => jest.advanceTimersByTimeAsync(30000));
    expect(screen.getByText(OLD)).toBeOnTheScreen();
    expect(screen.getByText('Harga belum bisa diperbarui, coba lagi sebentar lagi')).toBeOnTheScreen();
    expect(screen.getByRole('button', SEND)).toBeDisabled();

    answers['/quote'] = quote(false); // pulih sendiri, tetapi harus disetujui lagi
    await act(async () => jest.advanceTimersByTimeAsync(45000));
    expect(screen.queryByText(OLD)).toBeNull();
    expect(screen.getByRole('checkbox', AGREE)).not.toBeChecked();
    expect(screen.getByRole('button', SEND)).toBeDisabled();
  } finally {
    jest.useRealTimers();
  }
});

test('"Lihat order" membuang formulir dari tumpukan', async () => {
  fakeServer({ reads, writes: [{ status: 201, body: placed }] });
  const user = userEvent.setup();
  await renderInApp(<OrderFlow below={[{ name: 'StockDetail', params: STOCK }]} />);
  await agreeAndSend(user);
  await user.press(await screen.findByRole('button', DETAIL));
  expect(stack()).toEqual(['Main', 'StockDetail', 'OrderDetail']);
});
