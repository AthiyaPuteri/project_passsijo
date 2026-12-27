import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { radius, space, useTheme } from '../../theme';
import { formatRupiah, toCents } from '../../utils/money';
import AppText from '../atoms/AppText';
import Card from '../atoms/Card';
import Icon from '../atoms/Icon';
import MoneyText from '../atoms/MoneyText';
import Loading from '../atoms/Loading';
import Skeleton from '../atoms/Skeleton';
import DoubleTapArea from './DoubleTapArea';
import EquityFigure from './EquityFigure';
import InlineError from './InlineError';

/**
 * Kartu "Total ekuitas" di Beranda, sama dengan web. Atas (hijau tua): berapa nilaiku. Bawah: uangku di mana, yaitu
 * daya beli, nilai saham, dan dana yang ditahan untuk order beli (tanpa baris itu, daya beli tampak tidak cocok dengan
 * total). Komposisi, modal bersih, dan laba/rugi terealisasi ada di Portofolio. Nilai yang tidak dikirim server tampil
 * "Belum tersedia", bukan nol.
 *
 * @param {object} props
 * @param {{ cash: import('../../services/accountService').Cash,
 *   performance: import('../../services/accountService').Performance } | null} props.balance
 * @param {any} props.error
 * @param {boolean} props.isLoading
 * @param {boolean} props.hidden Saldo disembunyikan (hooks/useBalanceVisibility).
 * @param {() => void} props.onToggleHidden
 * @param {() => void} props.onRetry
 * @returns {JSX.Element}
 */
export default function EquityCard({ balance, error, isLoading, hidden, onToggleHidden, onRetry }) {
  const { colors, styles } = useTheme(makeStyles);
  if (!balance && error && !isLoading) {
    return (
      <InlineError title={texts.balanceErrorTitle} body={texts.balanceErrorBody} error={error} onRetry={onRetry} />
    );
  }
  if (!balance) {
    return (
      <Loading accessibilityLabel={texts.balanceLoading}>
        <Card>
          <View style={styles.loading}>
            <Skeleton width={96} height={18} />
            <Skeleton width={240} height={36} />
            <Skeleton width="80%" height={18} />
            <Skeleton width="100%" height={36} />
          </View>
        </Card>
      </Loading>
    );
  }

  const { cash, performance } = balance;
  const held = cash.reservedForBuyOrders;
  return (
    <Card>
      <EquityFigure performance={performance} hidden={hidden} onToggleHidden={onToggleHidden} />
      <DoubleTapArea onDoubleTap={onToggleHidden} style={styles.funds}>
        <View style={styles.columns}>
          <Figure label={texts.buyingPower} value={cash.buyingPower} hidden={hidden} />
          <Figure label={texts.stockValue} value={performance.marketValue} hidden={hidden} />
        </View>
        {(toCents(held) ?? 0n) > 0n ? (
          <View
            style={styles.held}
            accessible
            accessibilityLabel={`${texts.heldShortLabel}: ${hidden ? texts.balanceHidden : formatRupiah(held)}`}
          >
            <Icon name="hourglass-medium" size={20} color={colors.ink2} />
            <View style={styles.heldLabel}>
              <AppText color={colors.ink2}>{texts.heldShort}</AppText>
            </View>
            <MoneyText value={held} variant="bodyStrong" hidden={hidden} />
          </View>
        ) : null}
      </DoubleTapArea>
    </Card>
  );
}

/** Keterangan di atas jumlahnya: dua kolom, atau satu kolom dengan teks besar. */
function Figure({ label, value, hidden }) {
  const { colors, styles, layoutScale } = useTheme(makeStyles);
  return (
    <View style={[styles.figure, layoutScale > 1.1 && styles.full]}>
      <AppText variant="small" color={colors.ink2}>
        {label}
      </AppText>
      <MoneyText value={value} variant="bodyStrong" hidden={hidden} />
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    loading: {
      gap: space.s16,
    },
    funds: {
      gap: space.s16,
    },
    columns: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.s12,
    },
    figure: {
      flexGrow: 1,
      flexBasis: 128,
      gap: space.s4,
    },
    full: {
      flexBasis: '100%',
    },
    held: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: space.s8,
      paddingVertical: space.s12,
      paddingHorizontal: space.s16,
      borderRadius: radius.r12,
      backgroundColor: colors.bg,
    },
    heldLabel: {
      flexGrow: 1,
    },
  });
