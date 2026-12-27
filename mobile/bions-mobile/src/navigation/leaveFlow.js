import { CommonActions } from '@react-navigation/native';

const isSame = (route, target) =>
  route?.name === target.name && Object.entries(target.params).every(([key, value]) => route.params?.[key] === value);

/**
 * Tutup alur kirim (order, dana) lalu buka `target`. Layar alurnya dibuang dari tumpukan, jadi tombol kembali tidak
 * membuka lagi formulir berisi order atau transfer yang sudah dikirim.
 *
 * @param {any} navigation
 * @param {string[]} flow Nama layar yang dibuang.
 * @param {{ name: string, params: object }} target Dipakai lagi bila sudah tepat di bawah alur itu.
 */
export function leaveFlow(navigation, flow, target) {
  navigation.dispatch((state) => {
    const kept = state.routes.filter((route) => !flow.includes(route.name));
    const routes = isSame(kept.at(-1), target) ? kept : [...kept, target];
    return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
  });
}
