/** Lebih lama dari ini, layar yang terbuka bukan akibat sentuhan itu (mis. notifikasi atau pembaca layar). */
const FRESH_MS = 1000;
let last = null;

/** Dipasang sebagai `onTouchStart` di akar app. @param {import('react-native').GestureResponderEvent} event */
export function rememberPress({ nativeEvent }) {
  last = { x: nativeEvent.pageX, y: nativeEvent.pageY, at: Date.now() };
}

/** @returns {[number, number, 0]|undefined} Titik sentuhan terakhir di layar, sebagai `transformOrigin`. */
export function pressPoint() {
  return last && Date.now() - last.at < FRESH_MS ? [last.x, last.y, 0] : undefined;
}
