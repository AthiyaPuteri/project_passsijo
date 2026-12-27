import { ActivityIndicator } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import InlineError from '../components/molecules/InlineError';
import Screen from '../components/molecules/Screen';
import { texts } from '../i18n/texts';
import { useAuthStore } from '../store/useAuthStore';
import { useTheme } from '../theme';

/**
 * Status "checking", atau gagal memulihkan sesi (mis. tanpa jaringan).
 * @returns {JSX.Element}
 */
export default function SessionScreen() {
  const { colors } = useTheme();
  const status = useAuthStore((s) => s.status);
  const restoreError = useAuthStore((s) => s.restoreError);
  const restore = useAuthStore((s) => s.restore);
  const logout = useAuthStore((s) => s.logout);

  return (
    <Screen>
      {status === 'restoreFailed' ? (
        <>
          <InlineError title={texts.sessionRestoreFailed} error={restoreError} onRetry={restore} />
          <Button title={texts.logoutButton} variant="secondary" onPress={logout} />
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.primary} accessibilityLabel={texts.loading} />
          <AppText align="center" color={colors.ink2}>
            {texts.loading}
          </AppText>
        </>
      )}
    </Screen>
  );
}
