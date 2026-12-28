/** Android tidak boleh memotret saldo untuk pengalih aplikasi (uji S13). */
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import { usePrivacyGuard } from '../../src/hooks/usePrivacyGuard';
import { useScreenShield } from '../../src/hooks/useScreenShield';
import RootNavigator from '../../src/navigation/RootNavigator';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useUiStore } from '../../src/store/useUiStore';
import { renderInApp } from './support/renderInApp';

// Sama dengan paketnya: layar baru boleh dipotret lagi setelah semua kunci dilepas.
const mockKeys = new Set();
jest.mock('expo-screen-capture', () => ({
  preventScreenCaptureAsync: async (key) => void mockKeys.add(key),
  allowScreenCaptureAsync: async (key) => void mockKeys.delete(key),
}));
// Yang diuji pembungkusnya di RootNavigator, bukan isi layarnya.
jest.mock('expo-notifications', () => ({ useLastNotificationResponse: () => null, AndroidImportance: {} }));
jest.mock('../../src/navigation/MainTabs', () => () => null);
jest.mock('../../src/screens/OrderDetailScreen', () => () => null);
jest.mock('../../src/screens/OrderResultScreen', () => () => null);
jest.mock('../../src/screens/HelpScreen', () => () => null);
const isBlocked = () => mockKeys.size > 0;
const isVisible = () => useUiStore.getState().balanceVisible;
const eye = () => act(() => useUiStore.getState().toggleBalance());
const wait = (ms) => act(() => jest.advanceTimersByTime(ms));

let listeners;
beforeEach(() => {
  jest.useFakeTimers();
  mockKeys.clear();
  listeners = {};
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(AppState, 'addEventListener').mockImplementation((name, listener) => {
    listeners[name] = listener;
    return { remove: () => {} };
  });
  useUiStore.getState().hideBalance();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('the shield is up while the balance is open, and stays up while Android takes its picture', async () => {
  await renderHook(() => usePrivacyGuard());
  expect(isBlocked()).toBe(false);
  await eye();
  expect(isBlocked()).toBe(true);
  await act(() => listeners.blur());
  expect(isVisible()).toBe(false);
  await wait(900);
  expect(isBlocked()).toBe(true);
  await wait(200);
  expect(isBlocked()).toBe(false);
});

test('opening the balance again at once keeps the shield', async () => {
  await renderHook(() => usePrivacyGuard());
  await eye();
  await eye();
  await eye();
  await wait(5000);
  expect(isVisible()).toBe(true);
  expect(isBlocked()).toBe(true);
});

test('hiding the balance does not lift the shield of a screen that shows cash', async () => {
  await renderHook(() => usePrivacyGuard());
  const screen = await renderHook(({ focused }) => useScreenShield(focused), { initialProps: { focused: true } });
  await eye();
  await eye();
  await wait(5000);
  expect(isBlocked()).toBe(true);
  await screen.rerender({ focused: false });
  await wait(5000);
  expect(isBlocked()).toBe(false);
});

test('order detail and order result show held cash, so they are shielded; other screens are not', async () => {
  useAuthStore.setState({ status: 'signedIn', user: { userId: 7 }, restore: () => {} });
  const nav = createNavigationContainerRef();
  await renderInApp(<NavigationContainer ref={nav}><RootNavigator /></NavigationContainer>);
  for (const [name, params] of [['OrderDetail', { orderId: 5 }], ['OrderResult', {}]]) {
    await act(() => nav.navigate('Help'));
    await wait(5000);
    expect(isBlocked()).toBe(false);
    await act(() => nav.navigate(name, params));
    expect([name, isBlocked()]).toEqual([name, true]);
  }
});
