import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Loading from '../components/atoms/Loading';
import Skeleton from '../components/atoms/Skeleton';
import AppHeader from '../components/molecules/AppHeader';
import { ListBoxLine, ListBoxRow } from '../components/molecules/ListBox';
import PageIntro from '../components/molecules/PageIntro';
import EmptyState from '../components/molecules/EmptyState';
import InlineError from '../components/molecules/InlineError';
import Notice from '../components/molecules/Notice';
import NotificationRow from '../components/molecules/NotificationRow';
import Pager from '../components/molecules/Pager';
import Screen from '../components/molecules/Screen';
import StaleNotice from '../components/molecules/StaleNotice';
import Toast from '../components/molecules/Toast';
import { isFirebaseBackend } from '../firebase/config';
import { useFocusReload } from '../hooks/useFocusReload';
import { NOTIFICATION_PAGE_SIZE, useNotificationPage } from '../hooks/useNotifications';
import { texts } from '../i18n/texts';
import { markAllNotificationsRead, markNotificationRead } from '../services/notificationService';
import { cardMargin, space, useTheme } from '../theme';
import { errorMessage } from '../utils/errors';
import { notificationTarget } from '../utils/notifications';

/**
 * Notifikasi (frame H2). Data: GET /notifications (terbaru dulu, berpaginasi; nomor halaman di route params).
 *
 * - Belum dibaca: latar teal muda + judul tebal. Tanda "dibaca" hanya dipasang setelah server
 *   mengonfirmasi POST /notifications/{id}/read; gagal → tetap tampil belum dibaca (tidak berpura-pura).
 * - Ketuk notifikasi dengan tautan yang dikenal → buka layar tujuan, yang memuat ulang datanya sendiri
 *   dari server (mis. Detail order). Tautan lain tidak dibuka (guide §6.3: hanya rute yang diizinkan).
 * - Tombol centang di header: POST /notifications/read-all, lalu muat ulang.
 * - Catatan di bawah daftar: notifikasi order di HP diatur di Pengaturan, atau belum tersedia (backend BIONS).
 *
 * @param {object} props
 * @param {any} props.navigation
 * @param {{ params?: { page?: number } }} props.route
 * @returns {JSX.Element}
 */
export default function NotificationsScreen({ navigation, route }) {
  const { colors } = useTheme();
  const page = route.params?.page ?? 1;
  const focusTick = useFocusReload();
  const [tick, setTick] = useState(0);
  const list = useNotificationPage(page, focusTick + tick);

  /**
   * Id yang dikonfirmasi server sudah dibaca sejak daftar terakhir dimuat. Diikat ke updatedAt:
   * setelah daftar dimuat ulang, readAt dari server yang berlaku (tidak dihitung dua kali).
   */
  const [confirmed, setConfirmed] = useState({ at: /** @type {number|null} */ (null), ids: new Set() });
  const [isMarkingAll, setMarkingAll] = useState(false);
  const [toast, setToast] = useState(/** @type {string|null} */ (null));
  const [failure, setFailure] = useState(/** @type {string|null} */ (null));
  const hideToast = useCallback(() => setToast(null), []);

  const data = list.data;
  const readIds = confirmed.at === list.updatedAt ? confirmed.ids : new Set();
  const isRead = (item) => Boolean(item.readAt) || readIds.has(item.notificationId);
  const hasUnread = data ? data.unreadCount - readIds.size > 0 : false;

  const reload = () => {
    setFailure(null);
    setTick((value) => value + 1);
  };

  const open = (item) => {
    setFailure(null);
    const target = notificationTarget(item.deepLink);

    if (!isRead(item)) {
      markNotificationRead(item.notificationId)
        .then(() =>
          setConfirmed((previous) => ({
            at: list.updatedAt,
            ids: new Set(previous.at === list.updatedAt ? previous.ids : []).add(item.notificationId),
          })),
        )
        .catch((error) => setFailure(errorMessage(error, { includeReference: false })));
    }

    if (!target) {
      if (item.deepLink) setToast(texts.notificationNoTarget);
      return;
    }
    // popTo untuk tab: `navigate` menumpuk layar tab kedua di atas yang sudah ada.
    if (target.route === 'orderDetail') navigation.navigate('OrderDetail', { orderId: target.orderId });
    if (target.route === 'researchDetail') navigation.navigate('ResearchDetail', { documentId: target.documentId });
    if (target.route === 'portfolio') navigation.popTo('Main', { screen: 'Invest', params: { tab: 'portfolio' } });
    if (target.route === 'orders') {
      navigation.popTo('Main', { screen: 'Invest', params: { tab: 'orders', filter: 'all' } });
    }
    if (target.route === 'home') navigation.popTo('Main', { screen: 'Home' });
    if (target.route === 'postDetail') navigation.navigate('PostDetail', { postId: target.postId });
    if (target.route === 'documents') navigation.navigate('Documents', { documentId: target.documentId });
    if (target.route === 'supportCase') navigation.navigate('SupportCase', { caseId: target.caseId });
    if (target.route === 'devices') navigation.navigate('Devices');
  };

  const markAll = async () => {
    setFailure(null);
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setToast(texts.markAllDone);
      setTick((value) => value + 1);
    } catch (error) {
      setFailure(errorMessage(error, { includeReference: false }));
    } finally {
      setMarkingAll(false);
    }
  };

  const header = (
    <AppHeader title={texts.notificationsTitle} onBack={() => navigation.goBack()} />
  );

  const listHeader = (
    <View>
      <PageIntro text={texts.heroNotifications} />
      <View style={styles.notices}>
        {toast ? <Toast message={toast} onHide={hideToast} /> : null}
        {failure ? <Notice kind="error" title={texts.notificationActionFailed} body={failure} /> : null}
        {data && list.error ? (
          <StaleNotice updatedAt={list.updatedAt} error={list.error} onRetry={list.refetch} />
        ) : null}
        {hasUnread ? (
          <View style={styles.markAll}>
            <Button variant="link" title={texts.markAllRead} onPress={markAll} disabled={isMarkingAll} />
          </View>
        ) : null}
      </View>
    </View>
  );

  let empty;
  if (!data && list.error) {
    empty = (
      <View style={styles.padded}>
        <InlineError title={texts.notificationsErrorTitle} error={list.error} onRetry={list.refetch} />
      </View>
    );
  } else if (!data) {
    empty = (
      <Loading>
        {[0, 1, 2, 3].map((index) => (
          <View key={index} style={styles.skeletonRow}>
            <Skeleton width={22} height={22} />
            <View style={styles.skeletonText}>
              <Skeleton width="85%" height={16} />
              <Skeleton width="60%" height={14} />
              <Skeleton width={64} height={12} />
            </View>
          </View>
        ))}
      </Loading>
    );
  } else {
    empty = <EmptyState icon="bell" title={texts.notificationsEmptyTitle} body={texts.notificationsEmptyBody} />;
  }

  const footer = (
    <View>
      {data ? (
        <Pager
          page={data.page}
          pageSize={data.pageSize ?? NOTIFICATION_PAGE_SIZE}
          total={data.total}
          onChange={(next) => navigation.setParams({ page: next })}
        />
      ) : null}
      <View style={styles.note}>
        <AppText variant="caption" color={colors.ink3}>
          {isFirebaseBackend ? texts.orderNoticesWhere : texts.pushUnavailable}
        </AppText>
      </View>
    </View>
  );

  return (
    <Screen header={header} fullWidth scroll={false}>
      <FlatList
        data={data ? data.data : []}
        keyExtractor={(item) => String(item.notificationId)}
        renderItem={({ item, index }) => (
          <ListBoxRow first={index === 0} last={index === data.data.length - 1}>
            <NotificationRow
              notification={item}
              isRead={isRead(item)}
              canOpen={notificationTarget(item.deepLink) !== null}
              onPress={open}
            />
          </ListBoxRow>
        )}
        ItemSeparatorComponent={RowLine}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        refreshControl={
          <RefreshControl refreshing={tick > 0 && list.isLoading} onRefresh={reload} tintColor={colors.primaryInk} />
        }
      />
    </Screen>
  );
}

/** Garis selebar kartu: baris yang belum dibaca berlatar warna sampai ke tepi. */
function RowLine() {
  return <ListBoxLine full />;
}

const styles = StyleSheet.create({
  notices: {
    gap: space.s12,
    paddingVertical: space.s8,
    paddingHorizontal: cardMargin,
  },
  markAll: {
    alignItems: 'flex-end',
  },
  padded: {
    paddingHorizontal: cardMargin,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: space.s12,
    paddingVertical: space.s16,
    paddingHorizontal: space.s20,
  },
  skeletonText: {
    flex: 1,
    gap: space.s8,
  },
  /** Frame H2 "Grup": padding 12/20, teks keterangan 12/16. */
  note: {
    paddingTop: space.s12,
    paddingBottom: space.s32,
    paddingHorizontal: space.s20,
  },
});
