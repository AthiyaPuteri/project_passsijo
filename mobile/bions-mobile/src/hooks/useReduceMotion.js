import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

// Satu langganan untuk seluruh app: hampir setiap tombol menanyakannya.
let isReduced = false;
const listeners = new Set();
function change(value) {
  isReduced = value;
  listeners.forEach((listener) => listener());
}
AccessibilityInfo.isReduceMotionEnabled().then(change).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', change);

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** @returns {boolean} true bila pengguna mengurangi gerakan di pengaturan HP; ikut berubah saat app terbuka. */
export function useReduceMotion() {
  return useSyncExternalStore(subscribe, () => isReduced);
}
