import { useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Icon from '../components/atoms/Icon';
import Skeleton from '../components/atoms/Skeleton';
import StatusPill from '../components/atoms/StatusPill';
import AppHeader from '../components/molecules/AppHeader';
import { ListBoxBottom, ListBoxLine, ListBoxRow, ListBoxTop } from '../components/molecules/ListBox';
import InlineError from '../components/molecules/InlineError';
import PageIntro from '../components/molecules/PageIntro';
import Screen from '../components/molecules/Screen';
import StaleNotice from '../components/molecules/StaleNotice';
import Toast from '../components/molecules/Toast';
import { useDevices } from '../hooks/useAccountData';
import { useFocusReload } from '../hooks/useFocusReload';
import { isFirebaseBackend } from '../firebase/config';
import { texts } from '../i18n/texts';
import { revokeDevice } from '../services/meService';
import { useAuthStore } from '../store/useAuthStore';
import { space, useTheme } from '../theme';
import { formatDateWib } from '../utils/datetime';
import { errorMessage } from '../utils/errors';

/**
 * Perangkat tepercaya (frame A9 "Keamanan"; tautan notifikasi /settings/devices). Hapus perangkat yang bukan
 * milik Anda: sesinya berakhir dan masuk dari perangkat itu ditolak. Perangkat ini
 * sendiri tidak punya tombol Hapus: untuk itu ada Keluar. Di bawah daftar ada Ganti sandi, langkah berikutnya bila ada
 * perangkat yang tidak dikenali.
 *
 * @returns {JSX.Element}
 */
export default function DevicesScreen({ navigation }) {
  const { colors, layoutScale } = useTheme();
  const focusTick = useFocusReload();
  const [tick, setTick] = useState(0);
  const devices = useDevices(focusTick + tick);
  const logout = useAuthStore((s) => s.logout);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);

  const wording = isFirebaseBackend ? texts.firebase : texts;

  async function revoke(device) {
    setBusyId(device.deviceId);
    try {
      const result = await revokeDevice(device.deviceId);
      if (result.currentSessionEnded) {
        await logout();
        return;
      }
      setToast(texts.deviceRemoved);
      setTick((value) => value + 1);
    } catch (error) {
      Alert.alert(texts.postActionFailed, errorMessage(error));
    } finally {
      setBusyId(null);
    }
  }

  const confirm = (device) =>
    Alert.alert(
      texts.deviceRemoveTitle,
      wording.deviceRemoveBody(device.label ?? texts.deviceUnnamed),
      [
        { text: texts.cancel, style: 'cancel' },
        { text: texts.deviceRemove, style: 'destructive', onPress: () => revoke(device) },
      ],
    );

  const header = <AppHeader title={texts.settingsDevices} onBack={() => navigation.goBack()} />;
  let empty = null;
  if (!devices.data && devices.error) {
    empty = <InlineError title={texts.settingsDevicesError} error={devices.error} onRetry={devices.refetch} />;
  } else if (!devices.data) {
    empty = <Skeleton width="70%" height={18} />;
  }

  return (
    <Screen header={header} scroll={false}>
      <FlatList
        data={devices.data ?? []}
        keyExtractor={(item) => String(item.deviceId)}
        ItemSeparatorComponent={ListBoxLine}
        ListHeaderComponent={
          <View>
            <PageIntro text={wording.devicesIntro} />
            <View style={styles.top}>
              {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
              {devices.data && devices.error ? (
                <StaleNotice updatedAt={devices.updatedAt} error={devices.error} onRetry={devices.refetch} />
              ) : null}
            </View>
            {devices.data?.length ? <ListBoxTop /> : null}
          </View>
        }
        ListEmptyComponent={empty ? <View style={styles.padded}>{empty}</View> : null}
        ListFooterComponent={
          <View>
            {devices.data?.length ? <ListBoxBottom /> : null}
            <View style={styles.top}>
              <Button
                variant="link"
                title={texts.settingsPassword}
                onPress={() => navigation.navigate('ChangePassword')}
              />
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <ListBoxRow>
            <View style={[styles.row, layoutScale > 1.1 && styles.rowLarge]}>
              <Icon name="device-mobile" size={24} color={colors.primaryInk} />
              <View style={layoutScale > 1.1 ? styles.textLarge : styles.text}>
                <AppText variant="bodyStrong">{item.label ?? texts.deviceUnnamed}</AppText>
                <AppText variant="small" color={colors.ink3}>
                  {item.lastSeenAt ? texts.deviceLastSeen(formatDateWib(item.lastSeenAt)) : texts.deviceNeverSeen}
                </AppText>
                {item.current ? <StatusPill label={texts.deviceCurrent} tone="process" icon="check-circle" /> : null}
                {item.status === 'PENDING' ? (
                  <StatusPill label={texts.devicePending} tone="waiting" icon="clock" />
                ) : null}
              </View>
              {item.current ? null : (
                <Button
                  variant="secondary"
                  title={texts.deviceRemove}
                  onPress={() => confirm(item)}
                  loading={busyId === item.deviceId}
                  disabled={busyId !== null}
                />
              )}
            </View>
          </ListBoxRow>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingVertical: space.s8,
    paddingHorizontal: space.s20,
    gap: space.s12,
  },
  padded: {
    paddingHorizontal: space.s20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    paddingVertical: space.s12,
    paddingHorizontal: space.s20,
  },
  text: {
    flex: 1,
    gap: space.s4,
  },
  /** Teks besar: tombol Hapus turun ke bawah keterangan supaya nama perangkat tidak terpotong. */
  rowLarge: {
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  textLarge: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '75%',
    gap: space.s4,
  },
});
