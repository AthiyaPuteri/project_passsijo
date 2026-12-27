import { StyleSheet, View } from 'react-native';
import { radius, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import PressFace from '../atoms/PressFace';

/**
 * Chip pilihan cepat di bawah isian angka (form order, dana virtual): tinggi 36, area tekan 48 lewat hitSlop.
 * Chip yang nilainya sama dengan isian tampil aktif (teal tua, teks putih).
 *
 * @param {object} props
 * @param {string} [props.label] Label kelompok untuk pembaca layar.
 * @param {Array<{ key: string, label: string, isActive: boolean, onPress: () => void }>} props.items
 * @param {boolean} [props.disabled=false]
 * @returns {JSX.Element|null}
 */
export default function PresetChips({ label, items, disabled = false }) {
  const { colors, styles } = useTheme(makeStyles);
  if (items.length === 0) return null;
  return (
    <View style={styles.row} accessibilityLabel={label}>
      {items.map((item) => (
        <PressFace
          key={item.key}
          onPress={item.onPress}
          disabled={disabled}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityState={{ selected: item.isActive }}
          style={({ pressed }) => [styles.chip, item.isActive && styles.active, pressed && styles.pressed]}
        >
          <AppText variant="label" color={item.isActive ? colors.primaryInk : colors.ink}>
            {item.label}
          </AppText>
        </PressFace>
      ))}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s8,
  },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.s12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.ink3,
    backgroundColor: colors.panel,
  },
  active: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  pressed: {
    opacity: 0.5,
  },
});
