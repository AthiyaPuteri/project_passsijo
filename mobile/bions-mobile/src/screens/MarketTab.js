import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import Loading from '../components/atoms/Loading';
import Skeleton from '../components/atoms/Skeleton';
import ChipGroup from '../components/molecules/ChipGroup';
import EmptyState from '../components/molecules/EmptyState';
import FilterField from '../components/molecules/FilterField';
import InfoNote from '../components/molecules/InfoNote';
import InlineError from '../components/molecules/InlineError';
import { ListBoxLine, ListBoxRow, ListBoxTop } from '../components/molecules/ListBox';
import MarketSessionBoard from '../components/molecules/MarketSessionBoard';
import PageHero from '../components/molecules/PageHero';
import Pager from '../components/molecules/Pager';
import StaleNotice from '../components/molecules/StaleNotice';
import StockRow from '../components/molecules/StockRow';
import Toast from '../components/molecules/Toast';
import { useWatchlists } from '../hooks/useHomeData';
import { INSTRUMENT_PAGE_SIZE, useInstrumentPage, useLatestDays } from '../hooks/useInvestData';
import { useTodaySession } from '../hooks/useStockData';
import { useWatchlistEditor } from '../hooks/useWatchlistToggle';
import { useScrollToTop } from '../hooks/useScrollToTop';
import { texts } from '../i18n/texts';
import { assistantClearance, cardMargin, space, useTheme } from '../theme';
import { cleanSearch, dayChange, isPriceDelayed, matchesSearch, quoteDate } from '../utils/market';
import { allWatched, chosenList } from '../utils/watchlists';

/** Jeda setelah ketikan terakhir sebelum mencari di server. */
const SEARCH_DELAY_MS = 350;

/**
 * Bagian Pasar di tab Investasi (frame I1 Semua saham, I2 Pantauan saya, S3 gagal, S10 kosong).
 * Data: GET /instruments per halaman + /quote per baris, GET /watchlists, GET /market/sessions/today.
 * Persen harian (keputusan pemilik 22 Des 2026) dari hari bursa terakhir. Tanpa kartu indeks.
 * Bila pengguna punya beberapa daftar pantauan, chip nama daftar muncul di bawah saringan "Pantauan saya".
 * "Semua saham" dicari di server; Pantauan sudah dimuat seluruhnya, jadi disaring di app.
 * Tampilan: panel judul, papan sesi, chip dengan jumlah, baris saham dalam satu kartu, catatan berikon.
 *
 * @param {object} props
 * @param {any} props.navigation
 * @param {'all'|'watchlist'} props.list
 * @param {number|null} props.watchlistId Daftar pantauan yang dipilih; null = daftar utama.
 * @param {number} props.page
 * @param {string} props.search Kata cari yang sudah dikirim ke server.
 * @param {(params: object) => void} props.onChangeParams
 * @param {number} props.reloadKey
 * @param {number} props.reselectTick Naik saat tab yang sedang terbuka ditekan lagi.
 * @returns {JSX.Element}
 */
export default function MarketTab({
  navigation,
  list,
  watchlistId,
  page,
  search,
  onChangeParams,
  reloadKey,
  reselectTick,
}) {
  const { colors, styles } = useTheme(makeStyles);
  const listRef = useScrollToTop(navigation, reselectTick);
  const [pullTick, setPullTick] = useState(0);
  const [filter, setFilter] = useState(search);
  const isWatchlist = list === 'watchlist';
  const term = filter.trim();
  /** Kata cari yang menghasilkan baris sekarang; di "Semua saham" itu yang sudah dijawab server. */
  const shownTerm = isWatchlist ? term : search;

  useEffect(() => {
    if (term === search) return undefined;
    const timer = setTimeout(() => onChangeParams({ search: term, marketPage: 1 }), term ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [term, search, onChangeParams]);

  const instruments = useInstrumentPage(page, search, reloadKey + pullTick, !isWatchlist);
  const watchlists = useWatchlists(reloadKey + pullTick);
  const openList = chosenList(watchlists.data, watchlistId);
  const editor = useWatchlistEditor(watchlists, {
    openList: isWatchlist ? openList : null,
    onManage: (id) => onChangeParams({ list: 'watchlist', watchlistId: id }),
  });
  const session = useTodaySession();

  const query = isWatchlist ? watchlists : instruments;
  const source = isWatchlist ? (openList?.items ?? []) : (instruments.data?.items ?? []);
  const rows = isWatchlist && term ? source.filter((item) => matchesSearch(item, term)) : source;
  // Hasil pencarian sebelumnya tidak ditampilkan sebagai hasil kata yang baru.
  const hasData = isWatchlist ? watchlists.data != null : instruments.data?.search === search;
  // Bar hanya untuk saham yang `latestDay`-nya bukan hari harga terakhir: semua di Pantauan, dan di daftar
  // hanya sebelum harga pertama hari ini.
  const hasLatestDay = (item) => Boolean(item.latestDay) && item.latestDay.sessionDate === quoteDate(item.quote);
  const latestDays = useLatestDays(
    source.filter((item) => item.quote && !hasLatestDay(item)).map((item) => item.instrumentId),
    reloadKey + pullTick,
  );
  const changeOf = (item) =>
    dayChange(item.quote, hasLatestDay(item) ? item.latestDay : latestDays.data?.[item.instrumentId], session.data);
  const chips = [
    // Dengan kata cari, `total` hanya jumlah yang cocok.
    { key: 'all', label: texts.marketAll, count: instruments.data?.search === '' ? instruments.data.total : null },
    {
      key: 'watchlist',
      label: texts.marketWatchlist,
      count: watchlists.data ? allWatched(watchlists.data).length : null,
    },
  ].map((item) => ({
    key: item.key,
    label: item.count != null ? texts.filterWithCount(item.label, item.count) : item.label,
  }));
  const listChips = (watchlists.data ?? []).map((item) => ({
    key: String(item.watchlistId),
    label: texts.filterWithCount(item.name, item.items.length),
  }));
  const showBox = hasData && rows.length > 0;

  const openStock = (item) =>
    navigation.navigate('StockDetail', { instrumentId: item.instrumentId, symbol: item.symbol });

  const header = (
    <View style={styles.header}>
      <MarketSessionBoard session={session} />
      <ChipGroup
        label={texts.marketListLabel}
        items={chips}
        value={list}
        onChange={(key) => onChangeParams({ list: key })}
      />
      {isWatchlist && listChips.length > 1 ? (
        <ChipGroup
          scroll
          label={texts.watchlistPickLabel}
          items={listChips}
          value={String(openList.watchlistId)}
          onChange={(key) => onChangeParams({ watchlistId: Number(key) })}
        />
      ) : null}
      <FilterField
        value={filter}
        onChangeText={(text) => setFilter(cleanSearch(text))}
        placeholder={texts.filterPlaceholder}
        label={texts.filterLabel}
      />
      {editor.message ? <Toast message={editor.message} onHide={editor.clearMessage} /> : null}
      {hasData && query.error ? (
        <StaleNotice updatedAt={query.updatedAt} error={query.error} onRetry={query.refetch} />
      ) : null}
    </View>
  );
  // Frame I2: nama daftar dan jumlah saham jadi kepala wadah Pantauan.
  const listHeader = (
    <View>
      <PageHero title={texts.tabMarket} intro={texts.heroMarket} surface="surfaceSky" />
      {header}
      {showBox && isWatchlist ? (
        <ListBoxTop title={openList.name} meta={texts.watchlistStockCount(openList.items.length)} />
      ) : null}
    </View>
  );

  let empty;
  if (!hasData && query.error) {
    empty = (
      <View style={styles.padded}>
        <InlineError
          title={isWatchlist ? texts.watchlistErrorTitle : texts.marketErrorTitle}
          error={query.error}
          onRetry={query.refetch}
        />
      </View>
    );
  } else if (!hasData) {
    empty = (
      <Loading>
        {[0, 1, 2, 3].map((index) => (
          <View key={index} style={styles.skeletonRow}>
            <Skeleton width={72} height={16} />
            <Skeleton width={160} height={14} />
          </View>
        ))}
      </Loading>
    );
  } else if (shownTerm && (!isWatchlist || source.length > 0)) {
    empty = (
      <EmptyState
        icon="magnifying-glass"
        title={isWatchlist ? texts.filterEmptyWatchlist(shownTerm) : texts.filterEmptyTitle(shownTerm)}
        body={texts.filterEmptyBody}
        actionLabel={texts.clearFilter}
        onAction={() => setFilter('')}
      />
    );
  } else if (isWatchlist) {
    empty = (
      <EmptyState
        icon="star"
        title={texts.watchlistEmptyTitle}
        body={texts.watchlistEmptyBody}
        actionLabel={texts.seeAllStocks}
        onAction={() => onChangeParams({ list: 'all' })}
      />
    );
  } else {
    empty = <EmptyState icon="chart-line-up" title={texts.marketEmptyTitle} body={texts.marketEmptyBody} />;
  }

  const footer = (
    <View>
      {!isWatchlist && hasData ? (
        <Pager
          page={instruments.data.page}
          pageSize={instruments.data.pageSize ?? INSTRUMENT_PAGE_SIZE}
          total={instruments.data.total}
          onChange={(next) => onChangeParams({ marketPage: next })}
        />
      ) : null}
      <View style={styles.note}>
        <InfoNote text={texts.marketChangeNote} />
      </View>
    </View>
  );

  return (
    <FlatList
      ref={listRef}
      data={hasData ? rows : []}
      keyExtractor={(item) => String(item.instrumentId)}
      renderItem={({ item, index }) => (
        <ListBoxRow first={!isWatchlist && index === 0} last={index === rows.length - 1}>
          <StockRow
            item={item}
            market
            change={changeOf(item)}
            isDelayed={isPriceDelayed(item.quote, session.data)}
            onPress={openStock}
            watch={{
              isSaved: editor.isSaved(item.instrumentId),
              isBusy: editor.busyId === item.instrumentId,
              onToggle: () => editor.toggle(item.instrumentId),
            }}
          />
        </ListBoxRow>
      )}
      ItemSeparatorComponent={ListBoxLine}
      style={styles.list}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={empty}
      ListFooterComponent={footer}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={pullTick > 0 && query.isLoading}
          onRefresh={() => setPullTick((tick) => tick + 1)}
          tintColor={colors.primaryInk}
        />
      }
    />
  );
}

const makeStyles = (colors) => StyleSheet.create({
  list: {
    backgroundColor: colors.bg,
  },
  header: {
    gap: space.s12,
    paddingVertical: space.s12,
    paddingHorizontal: cardMargin,
  },
  padded: {
    paddingHorizontal: cardMargin,
  },
  skeletonRow: {
    minHeight: 68,
    marginHorizontal: cardMargin,
    marginBottom: 1,
    backgroundColor: colors.panel,
    justifyContent: 'center',
    gap: space.s8,
    paddingHorizontal: space.s20,
  },
  note: {
    paddingTop: space.s8,
    paddingBottom: assistantClearance,
    paddingHorizontal: cardMargin,
  },
});
