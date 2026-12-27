import { StyleSheet, View } from 'react-native';
import { cardMargin, radius, space, useTheme } from '../../theme';

/**
 * Kartu seperti di web: latar panel, sudut 24, tanpa bayangan. Tidak bisa ditekan.
 *
 * @param {object} props
 * @param {import('react').ReactNode} props.children Isi kartu.
 * @param {boolean} [props.flush=false] Tanpa padding: isi berupa baris yang mengatur padding sendiri.
 * @param {boolean} [props.inset=false] Beri jarak dari tepi layar (untuk isi Screen `fullWidth`).
 * @returns {JSX.Element}
 */
export default function Card({ children, flush = false, inset = false }) {
  const { styles } = useTheme(makeStyles);
  return <View style={[styles.card, !flush && styles.padded, inset && styles.inset]}>{children}</View>;
}

const makeStyles = (colors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.panel,
      borderRadius: radius.card,
    },
    padded: {
      padding: space.s20,
      gap: space.s12,
    },
    inset: {
      marginHorizontal: cardMargin,
    },
  });
