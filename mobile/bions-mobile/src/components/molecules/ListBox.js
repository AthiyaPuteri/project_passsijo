import { StyleSheet, View } from 'react-native';
import { cardMargin, radius, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';

/**
 * Wadah putih bersudut lengkung untuk daftar FlatList yang panjang (Pasar): baris tetap item FlatList
 * terpisah (virtualisasi jalan), tiap potongan memakai garis kiri-kanan, kepala dan kaki menutup sudut.
 * Pakai: ListBoxTop di ListHeaderComponent, ListBoxRow di renderItem, ListBoxLine sebagai pemisah,
 * ListBoxBottom di ListFooterComponent.
 */

/**
 * @param {{ title?: string|null, meta?: string|null }} props Judul opsional di kepala wadah.
 * @returns {JSX.Element}
 */
export function ListBoxTop({ title = null, meta = null }) {
  const { colors, styles } = useTheme(makeStyles);
  return (
    <View style={[styles.box, styles.top]}>
      {title ? (
        <View style={styles.head} accessibilityRole="header">
          <View style={styles.title}>
            <AppText variant="section">{title}</AppText>
          </View>
          {meta ? (
            <AppText variant="caption" color={colors.ink3}>
              {meta}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * @param {{ first?: boolean, last?: boolean, children: import('react').ReactNode }} props `first` dan `last`: baris itu
 *   sendiri yang membentuk sudut wadah (tanpa ListBoxTop/ListBoxBottom), untuk baris yang berlatar warna.
 */
export function ListBoxRow({ first = false, last = false, children }) {
  const { styles } = useTheme(makeStyles);
  return <View style={[styles.box, first && styles.first, last && styles.last]}>{children}</View>;
}

/**
 * Garis antarbaris, menjorok 20 dari kiri dan kanan.
 *
 * @param {{ full?: boolean }} props `full`: selebar wadah, untuk baris yang berlatar warna.
 */
export function ListBoxLine({ full = false }) {
  const { styles } = useTheme(makeStyles);
  return (
    <View style={styles.box}>
      <View style={[styles.line, full && styles.lineFull]} />
    </View>
  );
}

export function ListBoxBottom() {
  const { styles } = useTheme(makeStyles);
  return <View style={[styles.box, styles.bottom]} />;
}

const makeStyles = (colors) => StyleSheet.create({
  box: {
    marginHorizontal: cardMargin,
    backgroundColor: colors.panel,
  },
  top: {
    minHeight: radius.card, // lebih rendah dari sudutnya, sudut ikut mengecil
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s12,
    paddingTop: space.s20,
    paddingBottom: space.s4,
    paddingHorizontal: space.s20,
  },
  title: {
    flexShrink: 1,
  },
  line: {
    height: 1,
    marginHorizontal: space.s20,
    backgroundColor: colors.line,
  },
  lineFull: {
    marginHorizontal: 0,
  },
  first: {
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    overflow: 'hidden',
  },
  last: {
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
    marginBottom: space.s12,
    overflow: 'hidden',
  },
  bottom: {
    height: radius.card,
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
    marginBottom: space.s12,
  },
});
