import Animated from 'react-native-reanimated';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { EASE, TIME } from '../../theme/motion';

const from = (transform, still) => ({ from: { opacity: 0, transform: [transform] }, to: { opacity: 1, transform: [still] } });
const WAYS = {
  rise: from({ translateY: 8 }, { translateY: 0 }),
  next: from({ translateX: 32 }, { translateX: 0 }),
  prev: from({ translateX: -32 }, { translateX: 0 }),
  // Tanpa pudar: layar yang memakainya sudah memudar masuk sendiri (native-stack).
  grow: { from: { transform: [{ scale: 0.9 }] }, to: { transform: [{ scale: 1 }] } },
  swap: from({ scale: 0.5 }, { scale: 1 }),
  sheet: { from: { transform: [{ translateY: '100%' }] }, to: { transform: [{ translateY: '0%' }] } },
};

/**
 * Isi yang masuk dengan gerakan singkat saat dipasang. Ganti `key` untuk memutarnya lagi.
 *
 * @param {object} props Props View lainnya diteruskan.
 * @param {keyof typeof WAYS|null} [props.way='rise'] null = tanpa gerakan, next = maju (dari kanan), prev = mundur (dari kiri), grow = membesar dari
 *   `transformOrigin` di style.
 * @returns {JSX.Element}
 */
export default function Appear({ way = 'rise', style, ...props }) {
  const isReduced = useReduceMotion();
  const motion = { animationName: WAYS[way], animationDuration: TIME.panel, animationTimingFunction: EASE.out };
  return <Animated.View {...props} style={[style, !isReduced && way && motion]} />;
}
