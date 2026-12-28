import { useEffect } from 'react';
import { Platform } from 'react-native';
import { allowScreenCaptureAsync, preventScreenCaptureAsync } from 'expo-screen-capture';

let lastKey = 0;

/**
 * Android: selama `isOn`, pengalih aplikasi menampilkan halaman kosong, dan tangkapan serta rekaman layar diblokir.
 * Menutup saldo saja tidak cukup, karena Android memotret app sebelum app sempat menggambar ulang. Foto itu diambil
 * sesaat setelah app ditinggalkan, jadi pelindungnya baru dilepas satu detik setelah `isOn` padam. Setiap pemakai
 * punya kunci sendiri: pelindung baru lepas setelah semuanya selesai.
 */
export function useScreenShield(isOn) {
  useEffect(() => {
    if (Platform.OS !== 'android' || !isOn) return undefined;
    const key = `shield-${(lastKey += 1)}`;
    preventScreenCaptureAsync(key).catch(() => {});
    return () => {
      setTimeout(() => allowScreenCaptureAsync(key).catch(() => {}), 1000);
    };
  }, [isOn]);
}
