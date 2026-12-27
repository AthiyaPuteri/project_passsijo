import { useCallback, useRef } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

/**
 * Tombol kembali Android melakukan hal yang sama dengan tombol tutup di header. Untuk layar hasil, yang gestur kembalinya
 * dimatikan di RootNavigator.
 * @param {() => void} onBack
 */
export function useHardwareBack(onBack) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useFocusEffect(
    useCallback(() => {
      const press = BackHandler.addEventListener('hardwareBackPress', () => {
        latest.current();
        return true;
      });
      return () => press.remove();
    }, []),
  );
}
