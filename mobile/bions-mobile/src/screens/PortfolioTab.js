import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import Loading from '../components/atoms/Loading';
import Skeleton from '../components/atoms/Skeleton';
import EmptyState from '../components/molecules/EmptyState';
import InlineError from '../components/molecules/InlineError';
import InfoNote from '../components/molecules/InfoNote';
import PageHero from '../components/molecules/PageHero';
import PortfolioSummary from '../components/molecules/PortfolioSummary';
import PositionRow from '../components/molecules/PositionRow';
import SectionHeader from '../components/molecules/SectionHeader';
import StaleNotice from '../components/molecules/StaleNotice';
import { useBalanceVisibility } from '../hooks/useBalanceVisibility';
import { usePerformance, usePositions } from '../hooks/useInvestData';
import { useCash } from '../hooks/useOrderData';
import { texts } from '../i18n/texts';
import { useAccountStore } from '../store/useAccountStore';
import { useScrollToTop } from '../hooks/useScrollToTop';
import { useShownAccount } from '../hooks/useShownAccount';
import { assistantClearance, cardMargin, space, useTheme } from '../theme';

/** Jarak antarkartu saham. */
function Gap() {
  const { styles } = useTheme(makeStyles);
  return <View style={styles.gap} />;
}

/**
 * Bagian Portofolio di tab Investasi (frame I11). Data: GET /accounts/{id}/performance (ekuitas,
 * laba/rugi, nilai per saham), /positions (saham), /cash (kas dan daya beli). Satu sumber gagal tidak
 * mengosongkan bagian lain (guide §10.1). Tampilan seperti web: panel judul, Total ekuitas dan Komposisi aset
 * (PortfolioSummary), lalu satu kartu per saham (PositionRow) sebagai pengganti tabel "Posisi saham".
 * Semua nilai rupiah milik pengguna ikut tertutup bersama saldo Beranda; tombol matanya ada di ringkasan.
 *
 * @param {object} props
 * @param {any} props.navigation
 * @param {(params: object) => void} props.onChangeParams
 * @param {number} props.reloadKey
 * @param {number} props.reselectTick Naik saat tab yang sedang terbuka ditekan lagi.
 * @returns {JSX.Element}
 */
export default function PortfolioTab({ navigation, onChangeParams, reloadKey, reselectTick }) {
  const { colors, styles } = useTheme(makeStyles);
  const listRef = useScrollToTop(navigation, reselectTick);
  const accountStatus = useAccountStore((s) => s.status);
  const accountId = useAccountStore((s) => s.activeAccountId);
  const accountError = useAccountStore((s) => s.error);
  const loadAccount = useAccountStore((s) => s.load);

  const [pullTick, setPullTick] = useState(0);
  const key = reloadKey + pullTick;
  const performance = usePerformance(accountId, key);
  const positions = usePositions(accountId, key);
  const cash = useCash(accountId, key);
  const { hidden, toggle } = useBalanceVisibility();
  const shownAccount = useShownAccount();

  if (accountStatus === 'error') {
    return (
      <View style={styles.padded}>
        <InlineError title={texts.accountErrorTitle} error={accountError} onRetry={loadAccount} />
      </View>
    );
  }
  if (accountStatus === 'empty') {
    return <EmptyState icon="wallet" title={texts.tabPortfolio} body={texts.accountEmpty} />;
  }

  const perf = performance.data;
  const holdings = new Map((perf?.holdings ?? []).map((item) => [item.instrumentId, item]));
  const count = positions.data?.length ?? 0;

  const header = (
    <View>
      <PageHero
        title={texts.tabPortfolio}
        intro={texts.heroPortfolio}
        surface="surfaceButter"
        account={shownAccount}
      />
      <PortfolioSummary
        performance={performance}
        cash={cash}
        hidden={hidden}
        onToggleHidden={toggle}
        onMoveFunds={(direction) => navigation.navigate('Funds', { direction })}
      />
      <SectionHeader title={texts.positionsTitle} meta={count > 0 ? texts.stocksCount(count) : undefined} />
      {positions.data && positions.error ? (
        <View style={styles.staleGap}>
          <StaleNotice updatedAt={positions.updatedAt} error={positions.error} onRetry={positions.refetch} />
        </View>
      ) : null}
    </View>
  );

  let empty;
  if (!positions.data && positions.error) {
    empty = (
      <View style={styles.inset}>
        <InlineError title={texts.positionsErrorTitle} error={positions.error} onRetry={positions.refetch} />
      </View>
    );
  } else if (!positions.data) {
    empty = (
      <Loading style={styles.skeletonRow}>
        <Skeleton width={80} height={18} />
        <Skeleton width={180} height={18} />
      </Loading>
    );
  } else {
    empty = (
      <EmptyState
        icon="wallet"
        title={texts.positionsEmptyTitle}
        body={texts.positionsEmptyBody}
        actionLabel={texts.exploreMarket}
        onAction={() => onChangeParams({ tab: 'market' })}
      />
    );
  }

  const footer = (
    <View style={styles.footer}>
      <InfoNote text={texts.portfolioSettleNote} />
    </View>
  );

  return (
    <FlatList
      ref={listRef}
      data={positions.data ?? []}
      extraData={hidden}
      keyExtractor={(item) => String(item.positionId ?? item.instrumentId)}
      style={styles.list}
      renderItem={({ item }) => (
        <View style={styles.inset}>
          <PositionRow
            position={item}
            holding={holdings.get(item.instrumentId) ?? null}
            hidden={hidden}
            onViewStock={() =>
              navigation.navigate('StockDetail', { instrumentId: item.instrumentId, symbol: item.symbol })
            }
            onSell={() =>
              navigation.navigate('OrderForm', { side: 'SELL', instrumentId: item.instrumentId, symbol: item.symbol })
            }
          />
        </View>
      )}
      ItemSeparatorComponent={Gap}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={footer}
      refreshControl={
        <RefreshControl
          refreshing={pullTick > 0 && (performance.isLoading || positions.isLoading || cash.isLoading)}
          onRefresh={() => {
            loadAccount(); // run baru bisa dimulai dari web
            setPullTick((tick) => tick + 1);
          }}
          tintColor={colors.primaryInk}
        />
      }
    />
  );
}

const makeStyles = (colors) => StyleSheet.create({
  padded: {
    padding: cardMargin,
  },
  list: {
    backgroundColor: colors.bg,
  },
  content: {
    flexGrow: 1,
  },
  footer: {
    paddingTop: space.s12,
    paddingBottom: assistantClearance,
    paddingHorizontal: cardMargin,
  },
  inset: {
    paddingHorizontal: cardMargin,
  },
  staleGap: {
    paddingHorizontal: cardMargin,
    paddingBottom: space.s12,
  },
  gap: {
    height: space.s12,
  },
  skeletonRow: {
    gap: space.s8,
    paddingVertical: space.s16,
    paddingHorizontal: space.s20,
  },
});
