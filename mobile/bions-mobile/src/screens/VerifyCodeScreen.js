import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import CodeInput from '../components/molecules/CodeInput';
import Screen from '../components/molecules/Screen';
import { texts } from '../i18n/texts';
import { useAuthStore } from '../store/useAuthStore';
import { useTheme } from '../theme';
import { formatCountdown, formatTimeWib } from '../utils/datetime';
import { CHALLENGE_OVER_CODES, errorMessage } from '../utils/errors';

/**
 * Frame A2. API tidak punya "kirim ulang": kode baru diminta dengan masuk ulang.
 * Bila kode habis waktu (hitung mundur di HP) atau server menolak tantangannya,
 * isian kode ditutup dan tombol utama berganti menjadi "Minta kode baru".
 * Jam HP bisa meleset, jadi server tetap penentu akhir (CODE_EXPIRED).
 *
 * @returns {JSX.Element}
 */
export default function VerifyCodeScreen({ navigation, route }) {
  const { colors } = useTheme();
  const { challenge } = route.params;
  const verifyCode = useAuthStore((s) => s.verifyCode);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [isRejected, setRejected] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const controller = useRef(null);
  const verify = useMutation({
    mutationFn: () => verifyCode({ challengeId: challenge.challengeId, code }, controller.current.signal),
  });
  const isSubmitting = verify.isPending;

  const expiresAt = Date.parse(challenge.expiresAt);
  const remaining = Number.isNaN(expiresAt) ? null : expiresAt - now;
  const isTimeUp = remaining !== null && remaining <= 0;
  const isOver = isRejected || isTimeUp;
  const canSubmit = code.length === 6 && !isSubmitting && !isOver;

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (isOver) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOver]);

  function requestNewCode() {
    navigation.popTo('Login', { reason: 'newCode' });
  }

  async function handleSubmit() {
    if (!canSubmit) return;
    controller.current = new AbortController();
    setError(null);
    try {
      await verify.mutateAsync();
    } catch (failure) {
      if (failure.name === 'AbortError') return;
      setError(errorMessage(failure));
      setCode('');
      if (CHALLENGE_OVER_CODES.includes(failure.code)) setRejected(true);
    }
  }

  return (
    <Screen title={texts.verifyHeader} onBack={requestNewCode} card>
      <AppText variant="section">{texts.verifyTitle}</AppText>
      <AppText color={colors.ink2}>{texts.verifyBody(challenge.sentTo)}</AppText>

      {isOver ? null : (
        <CodeInput value={code} onChangeText={setCode} accessibilityLabel={texts.codeLabel} />
      )}

      {error ? (
        <View accessibilityRole="alert">
          <AppText color={colors.loss}>{error}</AppText>
        </View>
      ) : null}

      {isOver ? (
        <>
          {error ? null : (
            <View accessibilityRole="alert">
              <AppText color={colors.warning}>{texts.codeExpiredNow}</AppText>
            </View>
          )}
          <Button title={texts.requestNewCode} onPress={requestNewCode} />
        </>
      ) : (
        <>
          {remaining === null ? null : (
            <AppText variant="small" color={colors.ink3}>
              {texts.codeExpires(formatTimeWib(challenge.expiresAt), formatCountdown(remaining))}
            </AppText>
          )}
          <Button title={texts.verifyButton} onPress={handleSubmit} disabled={!canSubmit} loading={isSubmitting} />
          <Button title={texts.signInAgain} variant="link" onPress={requestNewCode} />
        </>
      )}
    </Screen>
  );
}
