import { useEffect, useRef, useState } from 'react';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Input from '../components/atoms/Input';
import Notice from '../components/molecules/Notice';
import PasswordRules from '../components/molecules/PasswordRules';
import Screen from '../components/molecules/Screen';
import { texts } from '../i18n/texts';
import { changePassword } from '../services/authService';
import { useTheme } from '../theme';
import { errorMessage, isUncertainSend } from '../utils/errors';
import { checkPasswordChange } from '../utils/onboarding';

/**
 * Ganti sandi, dari Pengaturan dan dari Perangkat (tujuan notifikasi "perangkat baru"). HP ini tetap masuk; semua perangkat
 * lain keluar. Sandi hanya ada di memori layar ini.
 *
 * @returns {JSX.Element}
 */
export default function ChangePasswordScreen({ navigation }) {
  const { colors } = useTheme();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [issues, setIssues] = useState({});
  const [failure, setFailure] = useState(null);
  const [isSubmitting, setSubmitting] = useState(false);
  const [isDone, setDone] = useState(false);
  const controller = useRef(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function submit() {
    if (isSubmitting) return;
    const input = { currentPassword, newPassword };
    const found = checkPasswordChange(input);
    setIssues(found);
    setFailure(null);
    if (Object.keys(found).length) return;
    controller.current = new AbortController();
    setSubmitting(true);
    try {
      await changePassword(input, controller.current.signal);
      setCurrent('');
      setNew('');
      setDone(true);
    } catch (error) {
      if (error.name === 'AbortError') return;
      if (error.code === 'CURRENT_PASSWORD_WRONG') setIssues({ currentPassword: errorMessage(error) });
      else setFailure(error);
    } finally {
      setSubmitting(false);
    }
  }

  let notice = null;
  if (failure && isUncertainSend(failure)) {
    notice = <Notice kind="warning" title={texts.confirmingBadge} body={texts.passwordUncertainBody} />;
  } else if (failure) {
    notice = <Notice kind="error" title={texts.passwordFailed} body={errorMessage(failure)} />;
  }

  return (
    <Screen title={texts.settingsPassword} onBack={() => navigation.goBack()} card>
      {isDone ? (
        <Notice kind="info" title={texts.passwordChanged} body={texts.passwordChangedBody} />
      ) : (
        <>
          <AppText color={colors.ink2}>{texts.passwordIntro}</AppText>
          {notice}
          <Input
            label={texts.passwordCurrent}
            value={currentPassword}
            onChangeText={setCurrent}
            secureTextEntry
            autoCapitalize="none"
            editable={!isSubmitting}
            error={issues.currentPassword}
          />
          <Input
            label={texts.passwordNew}
            value={newPassword}
            onChangeText={setNew}
            secureTextEntry
            autoCapitalize="none"
            editable={!isSubmitting}
            onSubmitEditing={submit}
            error={issues.newPassword}
          />
          <PasswordRules password={newPassword} />
          <Button title={texts.settingsPassword} onPress={submit} loading={isSubmitting} />
        </>
      )}
    </Screen>
  );
}
