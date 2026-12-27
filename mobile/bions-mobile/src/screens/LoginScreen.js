import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Card from '../components/atoms/Card';
import Input from '../components/atoms/Input';
import Logo from '../components/atoms/Logo';
import DisplaySwitcher from '../components/molecules/DisplaySwitcher';
import Screen from '../components/molecules/Screen';
import { texts } from '../i18n/texts';
import { useAuthStore } from '../store/useAuthStore';
import { cardMargin, space, useTheme } from '../theme';
import { errorMessage } from '../utils/errors';

/**
 * Masuk, dengan logo, pilihan bahasa dan tema, dan formulir di dalam kartu seperti di web. Backend memakai nama
 * pengguna, bukan email seperti di desain.
 * "Belum punya akun? Daftar" membuka pendaftaran (Tahap 20, fase 2 atas permintaan pemilik).
 * @returns {JSX.Element}
 */
export default function LoginScreen({ navigation, route }) {
  const { colors } = useTheme();
  const needsNewCode = route.params?.reason === 'newCode';
  const login = useAuthStore((s) => s.login);
  const notice = useAuthStore((s) => s.notice);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const controller = useRef(null);
  // Tanpa variabel, supaya kata sandi tidak ikut tersimpan di cache mutasi.
  const signIn = useMutation({
    mutationFn: () =>
      login({ username: username.trim(), password, deviceLabel: `BIONS ${Platform.OS}` }, controller.current.signal),
  });
  const isSubmitting = signIn.isPending;
  const canSubmit = username.trim() !== '' && password !== '' && !isSubmitting;

  useEffect(() => () => controller.current?.abort(), []);

  async function handleSubmit() {
    if (!canSubmit) return;
    controller.current = new AbortController();
    setError(null);
    try {
      const challenge = await signIn.mutateAsync();
      if (challenge) {
        setPassword('');
        navigation.setParams({ reason: undefined });
        navigation.navigate('VerifyCode', { challenge });
      }
    } catch (failure) {
      if (failure.name !== 'AbortError') setError(errorMessage(failure));
    }
  }

  return (
    <Screen fullWidth>
      <View style={styles.top}>
        <Logo height={36} />
        <DisplaySwitcher />
      </View>
      <View style={styles.form}>
        <Card>
          <View style={styles.fields}>
            <View accessibilityRole="header">
              <AppText variant="section">{texts.loginTitle}</AppText>
            </View>
            <AppText color={colors.ink2}>{texts.loginSubtitle}</AppText>
            {needsNewCode ? (
              <View accessibilityRole="alert">
                <AppText color={colors.ink2}>{texts.newCodeHint}</AppText>
              </View>
            ) : null}
            {notice ? (
              <View accessibilityRole="alert">
                <AppText color={colors.warning}>{texts[notice]}</AppText>
              </View>
            ) : null}
            <Input
              label={texts.username}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              editable={!isSubmitting}
            />
            <Input
              label={texts.password}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              editable={!isSubmitting}
              onSubmitEditing={handleSubmit}
              error={error}
            />
            <Button title={texts.loginButton} onPress={handleSubmit} disabled={!canSubmit} loading={isSubmitting} />
            <Button
              variant="link"
              title={texts.registerLink}
              onPress={() => navigation.navigate('Register')}
              disabled={isSubmitting}
            />
            <AppText variant="small" color={colors.ink3}>
              {texts.noRecovery}
            </AppText>
          </View>
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.s12,
    paddingLeft: space.s20,
    paddingRight: space.s8,
  },
  fields: {
    gap: space.s16,
  },
  form: {
    paddingTop: space.s12,
    paddingHorizontal: cardMargin,
  },
});
