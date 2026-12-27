import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { radius, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';

/**
 * Pilihan segmen (komponen "Tambah atau tarik", frame I17): kapsul bergaris, padding 4, segmen aktif putih
 * dengan teks tebal. Segmen 40 + bingkai 4 = 48 (file v2: 36; dinaikkan untuk area tekan). Pada teks besar, empat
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
  const isWrapped = items.length > 3 && layoutScale > 1.25;
  return (
    <View style={[styles.frame, isWrapped && styles.wrapped]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {items.map((item) => {
        const isActive = item.key === value;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            disabled={disabled || isActive}
            hitSlop={{ top: space.s4, bottom: space.s4 }}
            accessibilityRole="radio"
            accessibilityState={{ selected: isActive, disabled }}
            accessibilityLabel={item.label}
            style={({ pressed }) => [
              styles.segment,
              isWrapped && styles.half,
              isActive && styles.active,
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
  active: {
    backgroundColor: colors.panel,
    ...Platform.select({
      ios: { shadowColor: colors.scrim, shadowOpacity: 0.1, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
      android: { elevation: 1 },
    }),
  },
  pressed: {
    opacity: 0.7,
  },
});
