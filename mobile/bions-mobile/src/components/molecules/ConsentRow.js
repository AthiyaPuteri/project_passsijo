import { Pressable, StyleSheet, View } from 'react-native';
import { sentences } from '../../i18n/sentences';
import { texts } from '../../i18n/texts';
import { minTouchSize, space, useTheme } from '../../theme';
import { consentLine, isRequired } from '../../utils/consents';
import { formatDateWib } from '../../utils/datetime';
import AppText from '../atoms/AppText';
import CheckBox from '../atoms/CheckBox';

/**
 * Satu kebijakan dengan kotak centang (frame A3): judul, "Wajib"/"Opsional" di kanan, teksnya, lalu versi.
 * Persetujuan opsional tidak pernah dicentang otomatis.
 *
 * @param {object} props
 * @param {import('../../services/meService').Consent} props.consent
 * @param {string|null} props.text Teks yang berlaku untuk versi ini (utils/consents consentText).
 * @param {boolean} props.checked
 * @param {(next: boolean) => void} props.onChange
 * @param {boolean} [props.disabled=false]
 * @returns {JSX.Element}
 */
export default function ConsentRow({ consent, text, checked, onChange, disabled = false }) {
  const { colors, styles } = useTheme(makeStyles);
  const required = isRequired(consent);
  const title = texts.consentTitles[consent.purposeCode] ?? consent.purposeCode;
  const help = text ?? texts.legalMissingTitle;
  const line = consentLine(consent, formatDateWib(consent.publishedAt));
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={sentences(`${title}, ${required ? texts.consentRequired : texts.consentOptional}`, help, line)}
      style={({ pressed }) => [styles.row, pressed && styles.dim]}
    >
      <View style={disabled && styles.dim}>
        <CheckBox checked={checked} />
      </View>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{title}</AppText>
          </View>
          <AppText variant="caption" color={colors.ink3}>
            {required ? texts.consentRequired : texts.consentOptional}
          </AppText>
        </View>
        <AppText variant="small" color={colors.ink2}>
          {help}
        </AppText>
        <AppText variant="caption" color={colors.ink3}>
          {line}
        </AppText>
      </View>
    </Pressable>
  );
}

const makeStyles = () => StyleSheet.create({
  /** Frame A3: kotak 24 di kiri, judul 15 tebal, label Wajib/Opsional 12 di kanan, garis antar baris. */
  row: {
    minHeight: minTouchSize,
    flexDirection: 'row',
    gap: space.s12,
    paddingVertical: space.s16,
  },
  dim: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
    gap: space.s4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.s12,
  },
  flex: {
    flex: 1,
  },
});
