import { Fragment, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Skeleton from '../components/atoms/Skeleton';
import BottomActionBar from '../components/molecules/BottomActionBar';
import ConsentRow from '../components/molecules/ConsentRow';
import Divider from '../components/molecules/Divider';
import InlineError from '../components/molecules/InlineError';
import LegalLinks from '../components/molecules/LegalLinks';
import Notice from '../components/molecules/Notice';
import Screen from '../components/molecules/Screen';
import StepProgress from '../components/molecules/StepProgress';
import { useConsents, useLegalText } from '../hooks/useAccountData';
import { texts } from '../i18n/texts';
import { decideConsent } from '../services/meService';
import { space, useTheme } from '../theme';
import { consentAction, consentText, isRequired } from '../utils/consents';
import { errorMessage } from '../utils/errors';
import { onboardingConsents } from '../utils/onboarding';

/**
 * Langkah 1 dari 3 (frame A3): syarat dan pemberitahuan wajib, email ringkasan riset opsional (tidak dicentang
 * otomatis). "Setuju dan lanjut" mencatat setiap keputusan yang berubah untuk versi yang ditampilkan. Yang teksnya
 * belum disetujui admin untuk versi itu tidak bisa dicentang.
 *
 * @returns {JSX.Element}
 */
export default function OnboardingConsentScreen({ navigation }) {
  const { colors } = useTheme();
  const [tick, setTick] = useState(0);
  const query = useConsents(tick);
  const legalQuery = useLegalText(tick);
  const legal = legalQuery.data;
  const [checked, setChecked] = useState({});
  const [failure, setFailure] = useState(null);
  const [isSaving, setSaving] = useState(false);
  const items = query.data ? onboardingConsents(query.data) : [];

  useEffect(() => {
    if (query.data) {
      setChecked(Object.fromEntries(onboardingConsents(query.data).map((item) => [item.purposeCode, item.permitted])));
    }
  }, [query.data]);

  const required = items.filter(isRequired);
  const isTextMissing = legal !== null && required.some((item) => !consentText(item, legal));
  const allRequired = legal !== null && !isTextMissing && items.length > 0 && required.every((item) => checked[item.purposeCode]);

  async function next() {
    if (isSaving || !allRequired) return;
    setSaving(true);
    setFailure(null);
    try {
      for (const item of items) {
        const want = Boolean(checked[item.purposeCode]) && Boolean(consentText(item, legal));
        const action = want === item.permitted ? null : consentAction(item, want);
        if (action) await decideConsent({ purposeCode: item.purposeCode, version: item.version, action });
      }
      navigation.navigate('OnboardingRisk');
    } catch (error) {
      setFailure(error);
      if (error.code === 'POLICY_VERSION_OUTDATED') setTick((value) => value + 1);
    } finally {
      setSaving(false);
    }
  }

  let body;
  if ((!query.data && query.error) || (!legal && legalQuery.error)) {
    body = <InlineError title={texts.consentErrorTitle} error={query.error ?? legalQuery.error} onRetry={() => setTick((value) => value + 1)} />;
  } else if (!query.data || !legal) {
    body = <Skeleton width="80%" height={20} />;
  } else {
    body = (
      <View>
        {items.map((item, index) => (
          <Fragment key={item.purposeCode}>
            {index > 0 ? <Divider kind="line" /> : null}
            <ConsentRow
              consent={item}
              text={consentText(item, legal)}
              checked={Boolean(checked[item.purposeCode]) && Boolean(consentText(item, legal))}
              onChange={(value) => setChecked((previous) => ({ ...previous, [item.purposeCode]: value }))}
              disabled={isSaving || !consentText(item, legal)}
            />
          </Fragment>
        ))}
        {isTextMissing ? <Notice kind="info" title={texts.legalMissingTitle} body={texts.legalMissingBody} /> : <LegalLinks navigation={navigation} />}
      </View>
    );
  }

  return (
    <Screen
      title={texts.onboardingTitle}
      onBack={() => navigation.goBack()}
      card
      noBottomInset
      footer={
        <BottomActionBar reason={query.data && legal && !isTextMissing && !allRequired ? texts.onboardingRequiredReason : null}>
          <Button title={texts.onboardingAgree} onPress={next} disabled={!allRequired} loading={isSaving} flex />
        </BottomActionBar>
      }
    >
      <StepProgress step={1} total={3} />
      <View style={styles.intro}>
        <AppText variant="section">{texts.onboardingBeforeStart}</AppText>
        <AppText color={colors.ink2}>{texts.onboardingSimulationNote}</AppText>
      </View>
      {failure ? <Notice kind="error" title={texts.settingsSaveFailed} body={errorMessage(failure)} /> : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: {
    gap: space.s8,
  },
});
