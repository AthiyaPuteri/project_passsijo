import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useUiStore } from '../store/useUiStore';
import { useScreenShield } from './useScreenShield';

/**
 * Guard privasi (panduan v1.3 §4.3), dipasang sekali di atas semua layar: saldo ditutup begitu app tidak aktif
 * (background, pengalih aplikasi, layar terkunci) dan tetap tertutup saat kembali, sampai pengguna menekan
 * tombol mata. Di Android, `blur` juga datang saat panel notifikasi atau dialog dibuka; saldo ikut ditutup.
 * Selama saldo terbuka, layar juga dilindungi dari foto pengalih aplikasi (useScreenShield).
 */
export function usePrivacyGuard() {
  const hide = useUiStore((s) => s.hideBalance);
  useScreenShield(useUiStore((s) => s.balanceVisible));

  useEffect(() => {
    const change = AppState.addEventListener('change', (next) => {
      if (next !== 'active') hide();
    });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', hide) : null;
    return () => {
      change.remove();
      blur?.remove();
    };
  }, [hide]);
}
