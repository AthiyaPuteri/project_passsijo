import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Icon from '../components/atoms/Icon';
import AppHeader from '../components/molecules/AppHeader';
import BottomActionBar from '../components/molecules/BottomActionBar';
import Divider from '../components/molecules/Divider';
import InfoRow from '../components/molecules/InfoRow';
import Screen from '../components/molecules/Screen';
import { useHardwareBack } from '../hooks/useHardwareBack';
import { texts } from '../i18n/texts';
import { useAccountStore } from '../store/useAccountStore';
import { space, useTheme } from '../theme';
import { formatDateWib } from '../utils/datetime';
import { formatRupiah } from '../utils/money';
import { riskBandLabel } from '../utils/onboarding';

/**
 * Langkah 3 (frame A5): akun simulasi siap. Semua angka dari jawaban server (POST /applications):
 * modal awal virtual, profil risiko, run. App tidak membuat akun sendiri.
 * Params: { riskBand?, startingCash?, run? } — kosong bila akun ternyata sudah ada sebelumnya.
 *
 * @returns {JSX.Element}
 */
export default function OnboardingReadyScreen({ navigation, route }) {
  const { colors, styles } = useTheme(makeStyles);
  const { riskBand, startingCash, run } = route.params ?? {};
  const loadAccount = useAccountStore((s) => s.load);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  const goHome = () => navigation.popTo('Main', { screen: 'Home' });
  useHardwareBack(goHome);
  const cash = startingCash ? formatRupiah(startingCash) : null;

  return (
    <Screen
      header={<AppHeader title={texts.onboardingTitle} onBack={goHome} backIcon="x" backLabel={texts.close} />}
      card
      noBottomInset
      footer={
        <BottomActionBar>
          <Button title={texts.onboardingStart} onPress={goHome} flex />
        </BottomActionBar>
      }
    >
      <View style={styles.icon}>
        <Icon name="check-circle" size={40} color={colors.primaryInk} />
      </View>
      <View style={styles.text} accessibilityLiveRegion="polite">
        <AppText variant="title" accessibilityRole="header">
          {texts.onboardingReadyTitle}
        </AppText>
        <AppText color={colors.ink2}>{texts.onboardingReadyBody}</AppText>
      </View>
      <Divider kind="line" />
      <View>
        {cash ? <InfoRow label={texts.onboardingStartingCash} value={cash} /> : null}
        {riskBand ? <InfoRow label={texts.onboardingRiskBand} value={riskBandLabel(riskBand)} /> : null}
        {run ? (
          <InfoRow
            label={texts.simulationAccount}
            value={texts.onboardingRunLine(run.runNumber, formatDateWib(run.startedAt))}
          />
        ) : null}
      </View>
      {!cash ? (
        <AppText variant="small" color={colors.ink3}>
          {texts.onboardingExistingNote}
        </AppText>
      ) : null}
    </Screen>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  /** Frame A5: lingkaran 72 latar primarySoft dengan ikon centang. */
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  text: {
    gap: space.s8,
  },
});
