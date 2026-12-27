import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Input from '../components/atoms/Input';
import TextArea from '../components/atoms/TextArea';
import ChipGroup from '../components/molecules/ChipGroup';
import Notice from '../components/molecules/Notice';
import Screen from '../components/molecules/Screen';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import { texts } from '../i18n/texts';
import { createCase } from '../services/supportService';
import { space, useTheme } from '../theme';
import { errorMessage, isUncertainSend } from '../utils/errors';
import { checkNewCase, SUPPORT_CATEGORIES } from '../utils/support';

/**
 * Buka kasus baru (frame A8 "Buka kasus baru"): topik, subjek, dan pesan. Satu ketukan = satu kasus;
 * tanpa kirim ulang otomatis. Params: { orderId? } untuk kasus tentang order tertentu.
 *
 * @returns {JSX.Element}
 */
export default function NewSupportCaseScreen({ navigation, route }) {
  const { colors } = useTheme();
  const orderId = route.params?.orderId;
  const [category, setCategory] = useState(orderId ? 'TRADING' : null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [issues, setIssues] = useState({});
  const [failure, setFailure] = useState(null);
  const [isSending, setSending] = useState(false);
  const lock = useRef(false);
  const allowLeaving = useDiscardGuard(navigation, subject.trim() !== '' || message.trim() !== '', isSending);

  async function send() {
    if (lock.current) return;
    const found = checkNewCase({ subject, category, message });
    setIssues(found);
    if (Object.keys(found).length) return;
    lock.current = true;
    setSending(true);
    setFailure(null);
    try {
      const created = await createCase({
        subject: subject.trim(),
        category,
        message: message.trim(),
        ...(orderId ? { orderId } : {}),
      });
      allowLeaving();
      navigation.replace('SupportCase', { caseId: created.caseId });
    } catch (error) {
      setFailure(error);
    } finally {
      lock.current = false;
      setSending(false);
    }
  }

  const checkCases = () => {
    allowLeaving();
    navigation.popTo('Help');
  };
  const uncertain = failure && isUncertainSend(failure);
  return (
    <Screen title={texts.supportNewCase} onBack={() => navigation.goBack()} card>
      <AppText color={colors.ink2}>{texts.supportNewIntro}</AppText>
      {failure ? (
        uncertain ? (
          <Notice
            kind="warning"
            title={texts.composeUncertainTitle}
            body={texts.supportCaseUncertainBody}
            action={{ label: texts.supportCheckCases, onPress: checkCases }}
          />
        ) : (
          <Notice kind="error" title={texts.postActionFailed} body={errorMessage(failure)} />
        )
      ) : null}
      <View style={styles.field}>
        <AppText variant="small" color={colors.ink2}>
          {texts.supportCategoryLabel}
        </AppText>
        <ChipGroup
          wrap
          label={texts.supportCategoryLabel}
          items={SUPPORT_CATEGORIES.map((key) => ({ key, label: texts.supportCategories[key] }))}
          value={category}
          onChange={setCategory}
        />
        {issues.category ? (
          <AppText variant="caption" color={colors.loss}>
            {issues.category}
          </AppText>
        ) : null}
      </View>
      <Input
        label={texts.supportSubjectLabel}
        value={subject}
        onChangeText={setSubject}
        placeholder={texts.supportSubjectPlaceholder}
        editable={!isSending}
        error={issues.subject}
      />
      <TextArea
        label={texts.supportMessageLabel}
        value={message}
        onChangeText={setMessage}
        placeholder={texts.supportMessagePlaceholder}
        editable={!isSending}
        error={issues.message}
        showLabel
      />
      <AppText variant="caption" color={colors.ink3}>
        {texts.supportPrivacyNote}
      </AppText>
      <Button title={texts.supportSubmit} onPress={send} loading={isSending} loadingTitle={texts.composeSending} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: space.s8,
  },
});
