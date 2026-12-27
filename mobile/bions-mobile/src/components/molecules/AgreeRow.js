import { Pressable, StyleSheet, View } from 'react-native';
import { minTouchSize, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import CheckBox from '../atoms/CheckBox';

/**
 * Persetujuan kedua sebelum order atau dana dikirim. Tidak pernah tercentang sendiri.
 *
 * @param {object} props
 * @param {string} props.label Menyebut persis apa yang disetujui.
 * @param {boolean} props.checked
 * @param {(next: boolean) => void} props.onChange
 * @param {boolean} [props.disabled=false]
 * @returns {JSX.Element}
 */
export default function AgreeRow({ label, checked, onChange, disabled = false }) {
  const { styles } = useTheme(makeStyles);
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, (pressed || disabled) && styles.dim]}
    >
      <CheckBox checked={checked} />
      <View style={styles.text}>
        <AppText variant="small">{label}</AppText>
      </View>
    </Pressable>
  );
}

const makeStyles = () => StyleSheet.create({
  row: {
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    paddingHorizontal: space.s8,
  },
  dim: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
  },
});
