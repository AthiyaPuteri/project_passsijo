/** Langkah 1 onboarding: teks yang disetujui admin bisa dibaca, dan tanpa teks untuk versi itu tidak ada yang bisa disetujui. */
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { screen, userEvent } from '@testing-library/react-native';
import { queryClient } from '../../src/query/queryClient';
import { LEGAL_TEXT } from '../../src/firebase/legalText';
import LegalTextScreen from '../../src/screens/LegalTextScreen';
import OnboardingConsentScreen from '../../src/screens/OnboardingConsentScreen';
import { useAuthStore } from '../../src/store/useAuthStore';
import { fakeServer } from './support/fakeServer';
import { renderInApp } from './support/renderInApp';

const Stack = createNativeStackNavigator();
const Nothing = () => null;
const terms = {
  purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', version: 2, publishedAt: '2026-12-28T02:00:00.000Z',
  allowedActions: ['ACCEPT', 'DECLINE'], status: 'NO_DECISION', permitted: false, lastDecision: null,
};
const legal = { version: 2, publishedAt: terms.publishedAt, ...LEGAL_TEXT.TERMS_ACCEPTANCE, consents: {} };
const AGREE = { name: 'Setuju dan lanjut' };
const termsBox = () => screen.findByRole('checkbox', { name: /^Syarat layanan/ });

function Onboarding() {
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingConsent" component={OnboardingConsentScreen} />
        <Stack.Screen name="LegalText" component={LegalTextScreen} />
        <Stack.Screen name="OnboardingRisk" component={Nothing} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

beforeEach(() => useAuthStore.setState({ status: 'signedIn', user: { userId: 7 } }));
afterEach(() => {
  queryClient.clear();
  jest.restoreAllMocks();
});

test('teksnya bisa dibaca lengkap sebelum disetujui, lalu persetujuan dicatat untuk versi itu', async () => {
  const server = fakeServer({
    reads: { '/me/consents': { data: [terms] }, '/legal': legal },
    writes: [{ status: 200, body: { ...terms, permitted: true, status: 'ACCEPTED' } }],
  });
  const user = userEvent.setup();
  await renderInApp(<Onboarding />);
  expect(await termsBox()).not.toBeDisabled();

  await user.press(screen.getByRole('button', { name: 'Ketentuan layanan' }));
  for (const section of legal.terms.id.sections) expect(await screen.findByText(section.text)).toBeOnTheScreen();
  await user.press(screen.getAllByRole('button', { name: 'Kembali' }).at(-1));

  await user.press(await termsBox());
  await user.press(screen.getByRole('button', AGREE));
  expect(server.sent.map(({ path, body }) => [path, body])).toEqual([['/me/consents', { purposeCode: 'TERMS_ACCEPTANCE', version: 2, action: 'ACCEPT' }]]);
});

test.each([
  ['belum ada teks yang disetujui', { '/legal': { error: { code: 'LEGAL_TEXT_NOT_PUBLISHED', message: 'x' } } }],
  ['teksnya milik versi lain', { '/legal': { ...legal, version: 1 } }],
])('%s: tidak bisa dicentang atau dilanjutkan, dan alasannya tertulis', async (_, reads) => {
  const server = fakeServer({ reads: { '/me/consents': { data: [terms] }, ...reads } });
  const user = userEvent.setup();
  await renderInApp(<Onboarding />);
  expect(await screen.findByText(/Ketentuan layanan belum terbit/)).toBeOnTheScreen();
  expect(await termsBox()).toBeDisabled();
  await user.press(screen.getByRole('button', AGREE));
  expect(server.sent).toHaveLength(0);
});
