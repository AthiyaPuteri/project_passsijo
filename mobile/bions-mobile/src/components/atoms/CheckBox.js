import { StyleSheet, View } from 'react-native';
import { radius, space, useTheme } from '../../theme';
import Icon from './Icon';

/**
 * Gambar kotak centang 24 (frame A3). Barisnya yang bisa ditekan dan dibacakan pembaca layar.
 * @param {{ checked: boolean }} props
 */
export default function CheckBox({ checked }) {
  const { colors, styles } = useTheme(makeStyles);
  return (
    <View style={[styles.box, checked && styles.checked]}>
      {checked ? <Icon name="check" size={16} color={colors.panel} /> : null}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  box: {
    width: 24,
    height: 24,
    marginTop: space.s4,
    borderRadius: radius.r8 - 2,
    borderWidth: 2,
    borderColor: colors.ink2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
});
