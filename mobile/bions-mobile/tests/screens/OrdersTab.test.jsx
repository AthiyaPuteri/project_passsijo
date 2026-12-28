/** Tab Order: nilai order tertutup bersama saldo, juga untuk pembaca layar, sampai pengguna menekan tombol mata. */
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { screen, userEvent } from '@testing-library/react-native';
import { queryClient } from '../../src/query/queryClient';
import OrdersTab from '../../src/screens/OrdersTab';
import { useAccountStore } from '../../src/store/useAccountStore';
import { useAuthStore } from '../../src/store/useAuthStore';
import { fakeServer } from './support/fakeServer';
import { renderInApp } from './support/renderInApp';

const Stack = createNativeStackNavigator();
const order = {
  orderId: 88, version: 1, status: 'BARU_DARI_SERVER', side: 'BUY', symbol: 'BNSA', quantity: 200, filledQuantity: 0,
  limitPrice: '5500.00', submittedAt: '2026-12-23T04:00:00.000Z', createdAt: '2026-12-23T04:00:00.000Z',
};

function Orders({ navigation }) {
  return <OrdersTab navigation={navigation} filter="all" page={1} onChangeParams={() => {}} reloadKey={0} reselectTick={0} />;
}

afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

test('nilai order tertutup sampai tombol mata ditekan; status yang belum dikenal disebut apa adanya', async () => {
  useAuthStore.setState({ status: 'signedIn', user: { userId: 7 } });
  useAccountStore.setState({ status: 'ready', activeAccountId: 1, activePaperRunId: 11, activeRunNumber: 1, accountLabel: 'Akun' });
  fakeServer({ reads: { '/orders': { data: [order], total: 1, page: 1, pageSize: 20, counts: { open: 0, done: 1 } } } });
  const user = userEvent.setup();
  await renderInApp(
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Orders" component={Orders} />
      </Stack.Navigator>
    </NavigationContainer>,
  );

  expect(await screen.findByLabelText(/Saldo disembunyikan/)).toBeOnTheScreen();
  expect(screen.getByText('Status belum dikenal')).toBeOnTheScreen();
  expect(screen.queryByText('Rp1.100.000,00')).toBeNull();
  expect(screen.queryByLabelText(/1\.100\.000/)).toBeNull();

  await user.press(screen.getByRole('button', { name: 'Tampilkan saldo' }));
  expect(screen.getByText('Rp1.100.000,00')).toBeOnTheScreen();
  expect(screen.getByLabelText(/Rp1\.100\.000,00/)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Sembunyikan saldo' })).toBeOnTheScreen();
});
