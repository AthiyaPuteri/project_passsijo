/** Tombol asisten mengambang di kelima tab dan membuka percakapan; kembali membawa pengguna ke tab yang sama. */
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { screen, userEvent } from '@testing-library/react-native';
import MainTabs from '../../src/navigation/MainTabs';
import { queryClient } from '../../src/query/queryClient';
import AssistantScreen from '../../src/screens/AssistantScreen';
import { fakeServer } from './support/fakeServer';
import { renderInApp } from './support/renderInApp';

const Stack = createNativeStackNavigator();

afterEach(() => queryClient.clear());

test.each(['Beranda', 'Investasi', 'Riset', 'Komunitas', 'Profil'])('dari tab %s ke asisten dan kembali', async (tab) => {
  fakeServer({ reads: {} });
  const user = userEvent.setup();
  await renderInApp(
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen name="Assistant" component={AssistantScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await user.press(screen.getByRole('tab', { name: tab }));
  await user.press(screen.getByRole('button', { name: 'Asisten belajar AI' }));
  await user.press(await screen.findByRole('button', { name: 'Kembali' }));
  expect(await screen.findByRole('tab', { name: tab, selected: true })).toBeOnTheScreen();
});
