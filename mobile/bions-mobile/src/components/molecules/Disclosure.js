import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { minTouchSize, space, useTheme } from '../../theme';
import { EASE, TIME } from '../../theme/motion';
import Appear from '../atoms/Appear';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';

/**
 * Baris yang bisa dibuka-tutup: aturan perdagangan, sumber jawaban asisten, dan "Apa yang terjadi setelah dikirim?".
 *
 * @param {object} props
 * @param {string} props.title
 * @param {string} [props.subtitle]
 * @param {import('react').ReactNode} [props.children] Isi yang dilipat.
 * @param {() => void} [props.onPress] Bila ada, baris membuka lembar (mis. I7b) alih-alih melipat isi.
 * @returns {JSX.Element}
 */
export default function Disclosure({ title, subtitle, children, onPress }) {
  const { colors } = useTheme();
  const isReduced = useReduceMotion();
  const [isOpen, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        onPress={onPress ?? (() => setOpen((open) => !open))}
        accessibilityRole="button"
        accessibilityState={onPress ? undefined : { expanded: isOpen }}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <View style={styles.flex}>
          <AppText color={colors.ink}>{title}</AppText>
          {subtitle ? (
            <AppText variant="small" color={colors.ink2}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {/* File desain tidak punya caret-up: caret-down diputar. */}
        <Animated.View style={[{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }, !isReduced && styles.turn]}>
          <Icon name={onPress ? 'caret-right' : 'caret-down'} size={20} color={colors.ink} />
        </Animated.View>
      </Pressable>
      {isOpen ? <Appear style={styles.body}>{children}</Appear> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    paddingHorizontal: space.s20,
  },
  pressed: {
    opacity: 0.5,
  },
  flex: {
    flex: 1,
  },
  turn: {
    transitionProperty: 'transform',
    transitionDuration: TIME.enter,
    transitionTimingFunction: EASE.both,
  },
  body: {
    paddingTop: space.s4,
    paddingHorizontal: space.s20,
    paddingBottom: space.s16,
    gap: space.s8,
  },
});
