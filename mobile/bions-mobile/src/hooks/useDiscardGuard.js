import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { texts } from '../i18n/texts';

/**
 * Menahan keluar dari formulir yang sudah diisi: ditanya dulu, dan ditahan penuh selama sedang mengirim. Gestur iOS dimatikan
 * karena native-stack tidak bisa membatalkannya di tengah jalan; tombol kembali dan Android back tetap bertanya.
 *
 * @param {any} navigation
 * @param {boolean} isDirty
 * @param {boolean} isSending
 * @returns {() => void} Panggil sebelum pindah layar setelah berhasil, supaya tidak ditanya.
 */
export function useDiscardGuard(navigation, isDirty, isSending) {
  const mayLeave = useRef(false);

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isDirty });
  }, [navigation, isDirty]);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (mayLeave.current || !isDirty) return;
        event.preventDefault();
        if (isSending) return;
        Alert.alert(texts.composeDiscardTitle, texts.composeDiscardBody, [
          { text: texts.composeKeep, style: 'cancel' },
          { text: texts.composeDiscard, style: 'destructive', onPress: () => navigation.dispatch(event.data.action) },
        ]);
      }),
    [navigation, isDirty, isSending],
  );

  return useCallback(() => {
    mayLeave.current = true;
  }, []);
}
