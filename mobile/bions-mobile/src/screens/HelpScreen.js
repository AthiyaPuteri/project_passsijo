import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Loading from '../components/atoms/Loading';
import Skeleton from '../components/atoms/Skeleton';
import AppHeader from '../components/molecules/AppHeader';
import { ListBoxBottom, ListBoxLine, ListBoxRow, ListBoxTop } from '../components/molecules/ListBox';
import PageIntro from '../components/molecules/PageIntro';
import EmptyState from '../components/molecules/EmptyState';
import InlineError from '../components/molecules/InlineError';
import Pager from '../components/molecules/Pager';
import Screen from '../components/molecules/Screen';
import StaleNotice from '../components/molecules/StaleNotice';
import SupportCaseRow from '../components/molecules/SupportCaseRow';
import Toast from '../components/molecules/Toast';
import { SUPPORT_PAGE_SIZE, useSupportCases } from '../hooks/useAccountData';
import { useFocusReload } from '../hooks/useFocusReload';
import { texts } from '../i18n/texts';
import { cardMargin, space, useTheme } from '../theme';

/**
 * Bantuan (frame A8): "Buka kasus baru", lalu "Kasus Anda" terbaru dulu. Hanya kasus milik pelanggan ini.
 * Params: { page?, toast? }.
 *
 * @returns {JSX.Element}
 */
export default function HelpScreen({ navigation, route }) {
  const { colors } = useTheme();
  const page = route.params?.page ?? 1;
  const toast = route.params?.toast ?? null;
  const focusTick = useFocusReload();
  const [pullTick, setPullTick] = useState(0);
  const cases = useSupportCases(page, focusTick + pullTick);
  const data = cases.data;

  const listHeader = (
    <View>
      <PageIntro text={texts.heroHelp} />
      <View style={styles.top}>
        {toast ? <Toast message={toast} onHide={() => navigation.setParams({ toast: undefined })} /> : null}
        <Button title={texts.supportNewCase} onPress={() => navigation.navigate('NewSupportCase')} />
        {data && cases.error ? (
          <StaleNotice updatedAt={cases.updatedAt} error={cases.error} onRetry={cases.refetch} />
        ) : null}
      </View>
      <ListBoxTop title={texts.supportYourCases} />
    </View>
  );

  let empty;
  if (!data && cases.error) {
    empty = <InlineError title={texts.supportErrorTitle} error={cases.error} onRetry={cases.refetch} />;
  } else if (!data) {
    empty = (
      <Loading style={styles.skeleton}>
        <Skeleton width="70%" height={18} />
        <Skeleton width="50%" height={14} />
      </Loading>
    );
  } else {
    empty = <EmptyState icon="lifebuoy" title={texts.supportEmptyTitle} body={texts.supportEmptyBody} />;
  }

  return (
    <Screen header={<AppHeader title={texts.menuHelp} onBack={() => navigation.goBack()} />} scroll={false}>
      <FlatList
        data={data?.data ?? []}
        keyExtractor={(item) => String(item.caseId)}
        renderItem={({ item }) => (
          <ListBoxRow>
            <SupportCaseRow item={item} onPress={() => navigation.navigate('SupportCase', { caseId: item.caseId })} />
          </ListBoxRow>
        )}
        ItemSeparatorComponent={ListBoxLine}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <ListBoxRow>
            <View style={styles.padded}>{empty}</View>
          </ListBoxRow>
        }
        ListFooterComponent={
          <View>
            <ListBoxBottom />
            <View style={styles.footer}>
              {data ? (
                <Pager
                  page={data.page}
                  pageSize={data.pageSize ?? SUPPORT_PAGE_SIZE}
                  total={data.total}
                  onChange={(next) => navigation.setParams({ page: next })}
                />
              ) : null}
              <AppText variant="caption" color={colors.ink3}>
                {texts.supportNote}
              </AppText>
            </View>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={pullTick > 0 && cases.isLoading}
            onRefresh={() => setPullTick((tick) => tick + 1)}
            tintColor={colors.primaryInk}
          />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    gap: space.s12,
    paddingVertical: space.s16,
    paddingHorizontal: cardMargin,
  },
  padded: {
    paddingVertical: space.s8,
    paddingHorizontal: space.s20,
  },
  skeleton: {
    gap: space.s8,
  },
  footer: {
    paddingTop: space.s8,
    paddingHorizontal: space.s20,
    paddingBottom: space.s32,
    gap: space.s12,
  },
});
