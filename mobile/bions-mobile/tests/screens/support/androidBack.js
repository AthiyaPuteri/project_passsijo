import { BackHandler } from 'react-native';
import { act } from '@testing-library/react-native';

/**
 * Tombol kembali Android: yang didaftarkan terakhir dipanggil dulu, berhenti di yang menjawab `true`. Panggil sebelum layar
 * digambar; `jest.restoreAllMocks()` mengembalikannya.
 * @returns {() => Promise<boolean>} Menekan tombol kembali. `false`: tidak ada yang menangani, app akan ditutup.
 */
export function watchAndroidBack() {
  const handlers = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => void handlers.splice(handlers.indexOf(handler), 1) };
  });
  return async () => {
    let isHandled = false;
    await act(async () => {
      isHandled = [...handlers].reverse().some((handler) => handler());
    });
    return isHandled;
  };
}
