import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { radius, space, useTheme } from '../../theme';
import { EASE, TIME } from '../../theme/motion';
import AppText from '../atoms/AppText';

/**
 * Pilihan segmen (komponen "Tambah atau tarik", frame I17): kapsul bergaris, padding 4, segmen aktif putih
 * dengan teks tebal, latarnya bergeser ke pilihan baru. Segmen 40 + bingkai 4 = 48 (file v2: 36; dinaikkan untuk area tekan). Pada teks besar, empat
 * pilihan menjadi dua baris supaya tulisannya tidak keluar dari segmen.
 *
 * @param {object} props
 * @param {string} props.label Label kelompok untuk pembaca layar.
 * @param {Array<{ key: string, label: string }>} props.items
 * @param {string} props.value
 * @param {(key: string) => void} props.onChange
 * @param {boolean} [props.disabled=false]
 * @returns {JSX.Element}
 */
export default function SegmentedControl({ label, items, value, onChange, disabled = false }) {
  const { colors, styles, layoutScale } = useTheme(makeStyles);
  const isReduced = useReduceMotion();
  const [places, setPlaces] = useState({});
  const isWrapped = items.length > 3 && layoutScale > 1.25;
  // Sampai ukurannya diketahui, segmen aktif memakai latarnya sendiri.
  const place = places[value];
  return (
    <View style={[styles.frame, isWrapped && styles.wrapped]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {place ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            styles.active,
            { width: place.width, height: place.height, transform: [{ translateX: place.x }, { translateY: place.y }] },
            !isReduced && styles.slide,
          ]}
        />
      ) : null}
      {items.map((item) => {
        const isActive = item.key === value;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            onLayout={({ nativeEvent }) => setPlaces((known) => ({ ...known, [item.key]: nativeEvent.layout }))}
            disabled={disabled || isActive}
            hitSlop={{ top: space.s4, bottom: space.s4 }}
            accessibilityRole="radio"
            accessibilityState={{ selected: isActive, disabled }}
            accessibilityLabel={item.label}
            style={({ pressed }) => [
              styles.segment,
              isWrapped && styles.half,
              isActive && !place && styles.active,
              pressed && styles.pressed,
            ]}
          >
            <AppText
              variant={isActive ? 'label' : 'small'}
              color={isActive ? (item.color ?? colors.ink) : colors.ink2}
              align="center"
              fit={!item.label.includes(' ')}
            >
              {item.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  frame: {
    flexDirection: 'row',
    gap: space.s4,
    padding: space.s4,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrapped: {
    flexWrap: 'wrap',
  },
  half: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: '45%',
  },
  /** boxShadow, bukan elevation: di Android elevation menggambar latar ini di atas tulisan segmen. */
  active: {
    backgroundColor: colors.panel,
    boxShadow: `0 1px 3px ${colors.scrim}1A`,
  },
  thumb: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: radius.pill,
  },
  slide: {
    transitionProperty: ['transform', 'width'],
    transitionDuration: TIME.enter,
    transitionTimingFunction: EASE.both,
  },
  pressed: {
    opacity: 0.7,
  },
});
