import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { cardMargin, radius, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';

/**
 * Chip pilihan tunggal (komponen "Chip", frame I1/I14): tinggi 36, aktif teal/900 dengan teks putih tebal,
 * tidak aktif bergaris. Area tekan diperbesar ke 48 lewat hitSlop.
 *
 * @param {object} props
 * @param {string} props.label Label kelompok untuk pembaca layar.
 * @param {Array<{ key: string, label: string }>} props.items
 * @param {string} props.value
 * @param {(key: string) => void} props.onChange
 * @param {boolean} [props.scroll=false] Digeser ke samping, untuk pilihan yang jumlah dan panjangnya tidak tetap.
 *   Selebar layar: taruh di wadah berpadding `cardMargin`.
 * @param {boolean} [props.wrap=false] Chip terpisah yang membungkus ke baris berikutnya, untuk pilihan yang tidak muat
 *   sebaris (mis. enam topik kasus bantuan).
 * @returns {JSX.Element}
 */
export default function ChipGroup({ label, items, value, onChange, scroll = false, wrap = false }) {
  const { colors, styles } = useTheme(makeStyles);
  const group = (
    <View style={wrap ? styles.wrapRow : [styles.row, scroll && styles.free]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {items.map((item) => {
        const isActive = item.key === value;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            hitSlop={4}
            accessibilityRole="radio"
            accessibilityState={{ checked: isActive }}
            style={({ pressed }) => [
              styles.chip,
              scroll && styles.limited,
              wrap && styles.wrapChip,
              isActive && (wrap ? styles.wrapActive : styles.active),
              pressed && styles.pressed,
            ]}
          >
            <AppText
              variant={isActive ? 'label' : 'small'}
              color={isActive ? (wrap ? colors.primaryInk : colors.ink) : colors.ink2}
              align="center"
              numberOfLines={scroll ? 1 : undefined}
            >
              {item.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
  if (!scroll) return group;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.edge}
      contentContainerStyle={styles.edgeContent}
    >
      {group}
    </ScrollView>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  row: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: space.s4,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  free: {
    maxWidth: undefined,
    flexWrap: 'nowrap',
  },
  edge: {
    marginHorizontal: -cardMargin,
  },
  edgeContent: {
    paddingHorizontal: cardMargin,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s8,
  },
  wrapChip: {
    borderWidth: 1,
    borderColor: colors.ink3,
    backgroundColor: colors.panel,
  },
  wrapActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  /** Nama daftar boleh panjang; dipotong supaya chip lain tetap terlihat. */
  limited: {
    maxWidth: 240,
  },
  chip: {
    flexShrink: 1,
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: space.s16,
    borderRadius: radius.pill,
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
