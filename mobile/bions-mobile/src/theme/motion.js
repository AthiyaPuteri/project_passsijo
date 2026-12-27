import { cubicBezier } from 'react-native-reanimated';

/**
 * Lama (ms) dan lengkung gerakan, sama dengan web (frontend/src/styles/motion.css). Setiap gerakan berhenti sendiri dan
 * dimatikan bila pengguna mengurangi gerakan (hooks/useReduceMotion). Uang, galat, dan status berubah tanpa gerakan.
 */
export const TIME = { press: 90, enter: 180, panel: 240, accent: 360, sweep: 1100 };
export const EASE = {
  out: cubicBezier(0.2, 0, 0, 1),
  both: cubicBezier(0.4, 0, 0.2, 1),
  spring: cubicBezier(0.34, 1.56, 0.64, 1),
};
