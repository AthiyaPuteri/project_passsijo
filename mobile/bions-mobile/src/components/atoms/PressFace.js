import { useState } from 'react';
import { Pressable } from 'react-native';
import Animated from 'react-native-reanimated';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { EASE, TIME } from '../../theme/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Pengganti `Pressable` untuk tombol: mengecil sedikit saat ditekan, lalu memegas kembali.
 *
 * @param {import('react-native').PressableProps} props
 * @returns {JSX.Element}
 */
export default function PressFace({ style, ...props }) {
  const isReduced = useReduceMotion();
  const [isDown, setDown] = useState(false);
  const pressed = isDown && !props.disabled;
  const motion = {
    transform: [{ scale: pressed ? 0.94 : 1 }],
    transitionProperty: 'transform',
    transitionDuration: pressed ? TIME.press : TIME.panel,
    transitionTimingFunction: pressed ? EASE.out : EASE.spring,
  };
  return (
    <AnimatedPressable
      {...props}
      onPressIn={() => setDown(true)}
      onPressOut={() => setDown(false)}
      style={[typeof style === 'function' ? style({ pressed }) : style, !isReduced && motion]}
    />
  );
}
