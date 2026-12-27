import { Pressable, StyleSheet, View } from 'react-native';
import { space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';

/**
 * Baris menu Profil (frame A6 "Menu …"): ikon 24, judul 15, keterangan 13, caret kanan.
 * Tinggi 76 dengan keterangan, 56 tanpa; padding 16/20, jarak 16.
 * `danger` untuk Keluar: teks merah, tanpa caret.
 *
 * @param {object} props
 * @param {string} props.icon
 * @param {string} props.title
 * @param {string} [props.subtitle]
 * @param {() => void} props.onPress
 * @param {boolean} [props.danger=false]
 * @param {string} [props.accessibilityHint]
 * @returns {JSX.Element}
 */
export default function MenuRow({ icon, title, subtitle, onPress, danger = false, accessibilityHint }) {
  const { colors, ripple, styles } = useTheme(makeStyles);
  const color = danger ? colors.loss : colors.ink;
  return (
    <Pressable
      android_ripple={ripple}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.row, subtitle ? styles.tall : null, pressed && styles.pressed]}
    >
      <Icon name={icon} size={24} color={danger ? colors.loss : colors.primaryInk} />
      <View style={styles.text}>
        <AppText color={color}>{title}</AppText>
        {subtitle ? (
          <AppText variant="small" color={colors.ink3}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {danger ? null : <Icon name="caret-right" size={20} color={colors.ink3} />}
    </Pressable>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s16,
    paddingVertical: space.s16,
    paddingHorizontal: space.s20,
  },
  tall: {
    minHeight: 76,
  },
  pressed: {
    backgroundColor: colors.bg,
  },
  text: {
    flex: 1,
    gap: space.s4,
  },
});
