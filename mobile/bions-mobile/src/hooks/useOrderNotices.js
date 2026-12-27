import { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { askToNotify, mayNotify } from '../store/orderNotices';
import { useAuthStore } from '../store/useAuthStore';
import { useUiStore } from '../store/useUiStore';
import { notificationTarget } from '../utils/notifications';
import { useAppActive } from './useAppActive';

/**
 * Saklar notifikasi order. Izin HP baru diminta saat saklar dinyalakan, dan dibaca lagi setiap app kembali ke depan
 * (izinnya bisa diubah di pengaturan HP).
 *
 * @returns {{ isOn: boolean, isBlocked: boolean, toggle: (next: boolean) => Promise<void> }}
 *   isBlocked: pengguna ingin menyalakan, tetapi HP tidak mengizinkan. Penolakan tidak disimpan, jadi peringatannya hanya
 *   tampil sampai layar ditutup.
 */
export function useOrderNotices() {
  const isWanted = useUiStore((s) => s.prefs.orderNotices);
  const setOrderNotices = useUiStore((s) => s.setOrderNotices);
  const isActive = useAppActive();
  const [isAllowed, setAllowed] = useState(true);
  const [isRefused, setRefused] = useState(false);

  useEffect(() => {
    if (!isActive) return;
    mayNotify().catch(() => false).then((allowed) => {
      setAllowed(allowed);
      if (allowed) setRefused(false);
    });
  }, [isActive]);

  async function toggle(next) {
    const allowed = next && (await askToNotify().catch(() => false));
    if (next) setAllowed(allowed);
    setRefused(next && !allowed);
    setOrderNotices(allowed);
  }

  return { isOn: isWanted && isAllowed, isBlocked: isRefused || (isWanted && !isAllowed), toggle };
}

/** Ketukan pada notifikasi membuka Detail order, juga bila app baru dibuka olehnya. Tautan lain diabaikan. */
export function useOrderNoticeTap() {
  const navigation = useNavigation();
  const isSignedIn = useAuthStore((s) => s.status === 'signedIn');
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!isSignedIn || !response) return;
    Notifications.clearLastNotificationResponse(); // sekali saja: tidak terbuka lagi saat masuk berikutnya
    const target = notificationTarget(response.notification.request.content.data?.deepLink);
    if (target?.route === 'orderDetail') navigation.navigate('OrderDetail', { orderId: target.orderId });
  }, [isSignedIn, response, navigation]);
}
