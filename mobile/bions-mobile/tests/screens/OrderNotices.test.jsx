/** Saklar notifikasi order (izin HP diminta saat dinyalakan, penolakan tidak tampil sebagai "nyala") dan ketukannya. */
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useOrderNotices, useOrderNoticeTap } from '../../src/hooks/useOrderNotices';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useUiStore } from '../../src/store/useUiStore';

jest.mock('expo-notifications', () => ({
  useLastNotificationResponse: jest.fn(),
  clearLastNotificationResponse: jest.fn(),
  AndroidImportance: { NONE: 2, HIGH: 6 },
  getNotificationChannelAsync: jest.fn(async () => null),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined' })),
  requestPermissionsAsync: jest.fn(async () => {}),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {}),
  setNotificationChannelAsync: jest.fn(async () => {}),
}));

test('ketukan menunggu masuk, lalu membuka order itu sekali; tautan lain tidak dibuka', async () => {
  const tapped = (deepLink) => ({ notification: { request: { content: { data: { deepLink } } } } });
  Notifications.useLastNotificationResponse.mockReturnValue(tapped('/orders/42'));
  const Stack = createNativeStackNavigator();
  /** Seperti RootNavigator: belum ada layar sampai pengguna masuk. */
  function Root() {
    useOrderNoticeTap();
    const isSignedIn = useAuthStore((s) => s.status === 'signedIn');
    return isSignedIn ? (
      <Stack.Navigator>
        <Stack.Screen name="Main">{() => <Text>Beranda</Text>}</Stack.Screen>
        <Stack.Screen name="OrderDetail">{({ route }) => <Text>{`Order ${route.params.orderId}`}</Text>}</Stack.Screen>
      </Stack.Navigator>
    ) : null;
  }
  const app = () => <NavigationContainer><Root /></NavigationContainer>;
  const { rerender } = await render(app());
  expect(Notifications.clearLastNotificationResponse).not.toHaveBeenCalled();
  await act(() => useAuthStore.setState({ status: 'signedIn' }));
  expect(await screen.findByText('Order 42')).toBeTruthy();
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);

  Notifications.useLastNotificationResponse.mockReturnValue(tapped('https://contoh.test/orders/7'));
  await rerender(app());
  expect(screen.queryByText('Order 7')).toBeNull();
});

test('izin baru diminta saat dinyalakan; ditolak berarti mati dengan penjelasan, diizinkan berarti nyala', async () => {
  const { result } = await renderHook(() => useOrderNotices());
  await waitFor(() => expect(Notifications.getPermissionsAsync).toHaveBeenCalled());
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ isOn: false, isBlocked: false });

  await act(() => result.current.toggle(true));
  expect(result.current).toMatchObject({ isOn: false, isBlocked: true });
  expect(useUiStore.getState().prefs.orderNotices).toBe(false); // peringatannya tidak ikut ke kunjungan berikutnya

  Notifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
  Notifications.getNotificationChannelAsync.mockResolvedValueOnce({ importance: 2 });
  await act(() => result.current.toggle(true));
  expect(result.current).toMatchObject({ isOn: false, isBlocked: true }); // kanal order dimatikan di pengaturan HP

  await act(() => result.current.toggle(true));
  expect(result.current).toMatchObject({ isOn: true, isBlocked: false });

  await act(() => result.current.toggle(false));
  expect(result.current).toMatchObject({ isOn: false, isBlocked: false });
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(3);
  expect(useUiStore.getState().prefs.orderNotices).toBe(false);
});
