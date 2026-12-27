import { useState } from 'react';
import { StyleSheet } from 'react-native';
import Appear from '../components/atoms/Appear';
import AppBar from '../components/molecules/AppBar';
import Screen from '../components/molecules/Screen';
import TopTabs from '../components/molecules/TopTabs';
import { useAppBar } from '../hooks/useAppBar';
import { useFocusReload } from '../hooks/useFocusReload';
import { useWay } from '../hooks/useWay';
import { texts } from '../i18n/texts';
import { useLanguage } from '../theme';
import MarketTab from './MarketTab';
import OrdersTab from './OrdersTab';
import PortfolioTab from './PortfolioTab';

const TAB_KEYS = ['market', 'portfolio', 'orders'];

/**
 * Tab Investasi (guide §6.1): tab atas Pasar · Portofolio · Order. Tiap bagian punya panel judul sendiri, seperti
 * halaman Pasar, Portofolio, dan Order di web. Bagian aktif, saringan, dan halaman disimpan di parameter route
 * (guide §7.1), mis. navigate('Invest', { tab: 'orders' }) dari Beranda.
 *
 * Params (semua opsional): tab 'market'|'portfolio'|'orders', list 'all'|'watchlist', watchlistId,
 * filter 'all'|'open'|'done', marketPage, orderPage.
 *
 * @returns {JSX.Element}
 */
export default function InvestScreen({ navigation, route }) {
  useLanguage();
  const params = route.params ?? {};
  const tab = TAB_KEYS.includes(params.tab) ? params.tab : 'market';
  const way = useWay(TAB_KEYS.indexOf(tab));
  const reloadKey = useFocusReload();
  const appBar = useAppBar(navigation, reloadKey);
  const tabs = [
    { key: 'market', label: texts.tabMarket },
    { key: 'portfolio', label: texts.tabPortfolio },
    { key: 'orders', label: texts.tabOrders },
  ];

  const setParams = (next) => navigation.setParams(next);
  const [reselectTick, setReselectTick] = useState(0);
  const openTab = (key) => (key === tab ? setReselectTick((tick) => tick + 1) : setParams({ tab: key }));

  return (
    <Screen header={<AppBar {...appBar} />} noBottomInset scroll={false}>
      <TopTabs label={texts.investTabsLabel} items={tabs} value={tab} onChange={openTab} />
      <Appear key={tab} way={way} style={styles.tab}>
        {tab === 'market' ? (
          <MarketTab
            navigation={navigation}
            list={params.list === 'watchlist' ? 'watchlist' : 'all'}
            watchlistId={params.watchlistId ?? null}
            page={params.marketPage ?? 1}
            search={params.search ?? ''}
            onChangeParams={setParams}
            reloadKey={reloadKey}
            reselectTick={reselectTick}
          />
        ) : null}
        {tab === 'portfolio' ? (
          <PortfolioTab
            navigation={navigation}
            onChangeParams={setParams}
            reloadKey={reloadKey}
            reselectTick={reselectTick}
          />
        ) : null}
        {tab === 'orders' ? (
          <OrdersTab
            navigation={navigation}
            filter={['open', 'done'].includes(params.filter) ? params.filter : 'all'}
            page={params.orderPage ?? 1}
            onChangeParams={setParams}
            reloadKey={reloadKey}
            reselectTick={reselectTick}
          />
        ) : null}
      </Appear>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1 },
});
