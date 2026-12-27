/**
 * Notifikasi order di HP untuk mode Firebase. Tidak ada server yang mengirim, tetapi harga dihitung dari jam, jadi waktu
 * order terisi atau berakhir sudah diketahui: notifikasinya dijadwalkan di HP dan tetap muncul saat app tertutup.
 * Android boleh menundanya (paling lama satu jam); tepat waktu butuh izin khusus "Alarm & pengingat", sengaja tidak diminta.
 *
 * shortcut: order yang diubah dari HP lain baru ikut dijadwalkan ulang saat app ini memuat data lagi; ganti dengan push
 * dari server (FCM) saat notifikasi dipakai dengan backend BIONS.
 */
import * as Notifications from 'expo-notifications';
import { watchOrders } from '../firebase/backend';
import { texts } from '../i18n/texts';
import { useAuthStore } from './useAuthStore';
import { useUiStore } from './useUiStore';

const CHANNEL = 'orders';

const none = () => [];
let upcoming = none;
let scheduled = null;
let queue = Promise.resolve();

/** Samakan jadwal di HP dengan `upcoming`. Berurutan, supaya jadwal lama tidak menimpa yang baru. */
function sync() {
  queue = queue
    .then(async () => {
      const isOn = useUiStore.getState().prefs.orderNotices && useAuthStore.getState().status === 'signedIn';
      // Satu detik: iOS menolak waktu yang sudah lewat, dan sisanya jadi tidak terjadwal.
      const wanted = isOn ? upcoming().filter((item) => Date.parse(item.createdAt) > Date.now() + 1000) : [];
      const print = JSON.stringify([isOn, wanted]);
      if (print === scheduled) return;
      scheduled = null;
      if (!isOn) await Notifications.cancelAllScheduledNotificationsAsync();
      // Yang sudah waktunya tetapi masih ditunda Android dibiarkan, supaya terlambat dan bukan hilang.
      else for (const { identifier, content } of await Notifications.getAllScheduledNotificationsAsync()) {
        if (Date.parse(content.data?.createdAt) <= Date.now()) continue;
        await Notifications.cancelScheduledNotificationAsync(identifier);
      }
      // Expo Go di Android tidak bisa membuat kanal (expo/expo#53907); notifikasinya lalu memakai kanal bawaan.
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: texts.orderNotices, importance: Notifications.AndroidImportance.HIGH,
      }).catch(() => {});
      for (const { title, body, deepLink, createdAt } of wanted) {
        await Notifications.scheduleNotificationAsync({
          content: { title, body, data: { deepLink, createdAt } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: Date.parse(createdAt), channelId: CHANNEL },
        });
      }
      scheduled = print;
    })
    .catch(() => {}); // dicoba lagi saat data order dibaca berikutnya
  return queue;
}

watchOrders((userId, notices) => {
  const { status, user } = useAuthStore.getState();
  if (status !== 'signedIn' || user?.userId !== userId) return;
  upcoming = notices;
  sync();
});

useUiStore.subscribe((state, previous) => {
  if (state.prefs.orderNotices !== previous.prefs.orderNotices) sync();
});

// Setelah keluar, order orang itu tidak boleh muncul lagi di HP ini.
useAuthStore.subscribe((state, previous) => {
  if (state.status !== 'signedOut' || previous.status === 'signedOut') return;
  upcoming = none;
  sync();
  Notifications.clearLastNotificationResponse(); // ketukannya tidak boleh membuka order milik orang berikutnya
  Notifications.dismissAllNotificationsAsync().catch(() => {});
});

/** @returns {Promise<boolean>} Apakah HP mengizinkan notifikasi app ini, termasuk kanal ordernya (Android). */
export async function mayNotify() {
  if ((await Notifications.getPermissionsAsync()).status !== 'granted') return false;
  const channel = await Notifications.getNotificationChannelAsync(CHANNEL).catch(() => null);
  return channel?.importance !== Notifications.AndroidImportance.NONE;
}

/** Menampilkan pertanyaan izin dari HP, bila HP masih mau menanyakannya. @returns {Promise<boolean>} */
export async function askToNotify() {
  await Notifications.requestPermissionsAsync();
  return mayNotify();
}
