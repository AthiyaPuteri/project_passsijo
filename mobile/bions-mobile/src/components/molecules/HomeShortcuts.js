import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { cardMargin, minTouchSize, radius, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';
import PressFace from '../atoms/PressFace';

const SHORTCUTS = [
  { key: 'market', icon: 'magnifying-glass', label: 'shortcutMarket' },
  { key: 'orders', icon: 'receipt', label: 'shortcutOrders' },
  { key: 'funds', icon: 'wallet', label: 'shortcutFunds' },
  { key: 'documents', icon: 'file-text', label: 'shortcutDocuments' },
];

/**
 * Empat pintasan sama lebar di bawah kartu saldo (guide v1.3 S2.02). Dengan teks besar menjadi dua baris berisi dua,
 * supaya tulisannya tetap terbaca utuh.
 *
 * @param {{ onOpen: (key: 'market'|'orders'|'funds'|'documents') => void }} props
 * @returns {JSX.Element}
 */
export default function HomeShortcuts({ onOpen }) {
  const { colors, ripple, styles, layoutScale } = useTheme(makeStyles);
  const isLarge = layoutScale > 1.1;
  return (
    <View style={styles.row} accessibilityLabel={texts.shortcuts}>
      {SHORTCUTS.map((item) => (
        <View key={item.key} style={[styles.cell, isLarge && styles.half]}>
          <PressFace
            android_ripple={ripple}
            onPress={() => onOpen(item.key)}
            accessibilityRole="button"
            accessibilityLabel={texts[item.label]}
            style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Icon name={item.icon} size={24} color={colors.primaryInk} />
            </View>
            <AppText variant="caption" align="center" fit>
              {texts[item.label]}
            </AppText>
          </PressFace>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginHorizontal: cardMargin,
      paddingVertical: space.s8,
      paddingHorizontal: space.s4,
      borderRadius: radius.card,
      backgroundColor: colors.panel,
    },
    cell: {
      flexGrow: 1,
      flexBasis: '25%',
      padding: space.s4,
    },
    half: {
      flexBasis: '50%',
    },
    shortcut: {
      minHeight: minTouchSize,
      alignItems: 'center',
      gap: space.s4,
      paddingVertical: space.s8,
      borderRadius: radius.r12,
      overflow: 'hidden',
    },
    icon: {
      width: minTouchSize,
      height: minTouchSize,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    pressed: {
      opacity: 0.6,
    },
  });
