import { StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Skeleton from '../components/atoms/Skeleton';
import InlineError from '../components/molecules/InlineError';
import Notice from '../components/molecules/Notice';
import Screen from '../components/molecules/Screen';
import { useLegalText } from '../hooks/useAccountData';
import { useFocusReload } from '../hooks/useFocusReload';
import { getLanguage } from '../i18n/language';
import { texts } from '../i18n/texts';
import { space, useTheme } from '../theme';

/**
 * Ketentuan layanan atau kebijakan privasi, teks yang berlaku sekarang (dibuka dari onboarding dan dari Persetujuan).
 *
 * @returns {JSX.Element}
 */
export default function LegalTextScreen({ navigation, route }) {
  const { colors } = useTheme();
  const query = useLegalText(useFocusReload());
  const { name } = route.params;
  const content = query.data?.[name]?.[getLanguage()];

  let body;
  if (!query.data && query.error) {
    body = <InlineError title={texts.legalErrorTitle} error={query.error} onRetry={query.refetch} />;
  } else if (!query.data) {
    body = <Skeleton width="80%" height={20} />;
  } else if (!content) {
    body = <Notice kind="info" title={texts.legalMissingTitle} body={texts.legalMissingBody} />;
  } else {
    body = (
      <View style={styles.list}>
        <AppText color={colors.ink2}>{content.intro}</AppText>
        {content.sections.map((section, index) => (
          <View key={section.title} style={styles.section}>
            <AppText variant="bodyStrong" accessibilityRole="header">{`${index + 1}. ${section.title}`}</AppText>
            <AppText color={colors.ink2}>{section.text}</AppText>
          </View>
        ))}
      </View>
    );
  }

  return (
    <Screen title={content?.title ?? texts.legalTitles[name]} onBack={() => navigation.goBack()} card>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: space.s20,
  },
  section: {
    gap: space.s4,
  },
});
