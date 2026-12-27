import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { largeTextRow, radius, space, useTheme } from '../../theme';
import { HIDDEN_MONEY } from '../../utils/money';
import AppText from '../atoms/AppText';
import Skeleton from '../atoms/Skeleton';

/**
 * Kartu rincian: judul (opsional) lalu baris label–nilai.
 * Dipakai Tinjau order, Tinjau dana, dan layar hasil supaya rincian angka tampil seragam.
 *
 * @param {object} props
 * @param {string|null} [props.title]
 * @param {import('react').ReactNode} props.children Baris `DetailRow`.
 * @returns {JSX.Element}
 */
export default function DetailCard({ title = null, children }) {
  const { styles } = useTheme(makeStyles);
  return (
    <View style={styles.card}>
      {title ? (
        <View accessibilityRole="header" style={styles.title}>
          <AppText variant="section">{title}</AppText>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/**
 * Satu baris label–nilai di DetailCard. Nilai kosong tampil "Belum tersedia", bukan nol.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {string|null} props.value
 * @param {boolean} [props.strong=false] Nilai tebal (mis. total).
 * @param {boolean} [props.pending=false] Nilai sedang dimuat (skeleton).
 * @param {boolean} [props.divided=false] Baris penutup, dipisah garis tipis dari baris di atasnya.
 * @param {boolean} [props.hidden=false] Nilai uang disembunyikan, juga dari label pembaca layar.
 * @param {string} [props.color=colors.text]
 * @returns {JSX.Element}
 */
export function DetailRow({
  label,
  value,
  strong = false,
  pending = false,
  divided = false,
  hidden = false,
  color,
}) {
  const { colors, styles, layoutScale } = useTheme(makeStyles);
  const isLarge = layoutScale > 1.1;
  return (
    <View
      style={[styles.row, isLarge && largeTextRow.row, divided && styles.divided]}
      accessible
      accessibilityLabel={`${label}: ${hidden ? texts.balanceHidden : (value ?? texts.notAvailable)}`}
    >
      <View style={isLarge ? largeTextRow.label : styles.label}>
        <AppText color={colors.ink3}>{label}</AppText>
      </View>
      {pending ? (
        <Skeleton width={112} height={16} />
      ) : (
        <View style={isLarge ? largeTextRow.value : styles.value}>
          <AppText variant={strong ? 'bodyStrong' : 'body'} align="right" color={value ? color : colors.ink3}>
            {hidden ? HIDDEN_MONEY : (value ?? texts.notAvailable)}
          </AppText>
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  title: {
    paddingTop: space.s12,
    paddingBottom: space.s4,
  },
  card: {
    paddingHorizontal: space.s20,
    paddingVertical: space.s8,
    borderRadius: radius.card,
    backgroundColor: colors.panel,
  },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s16,
    paddingVertical: space.s8,
  },
  divided: {
    marginTop: space.s4,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  label: {
    flex: 1,
  },
  /** Nilai panjang (mis. nama akun) membungkus ke baris baru, tidak mendesak label. */
  value: {
    flexShrink: 1,
    maxWidth: '62%',
  },
});
