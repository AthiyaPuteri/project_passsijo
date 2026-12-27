import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { headerHeight, minTouchSize, radius, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';
import PressFace from '../atoms/PressFace';

/**
 * Header layar (frame A2): judul tebal di tengah, tombol kembali di kiri, dan satu aksi di kanan (mis. bintang pantauan).
 * Dipakai sebagai pengganti header bawaan navigator supaya label Simulasi berada di atas header.
 *
 * @param {object} props
 * @param {string} props.title
 * @param {() => void} [props.onBack] Bila ada, tampilkan tombol kembali.
 * @param {'caret-left'|'x'} [props.backIcon='caret-left'] `x` untuk layar tugas seperti form order (frame I5).
 * @param {string} [props.backLabel=texts.back] Label pembaca layar tombol kembali.
 * @param {{ icon?: string, text?: string, label: string, onPress: () => void, disabled?: boolean, primary?: boolean }} [props.rightAction]
 *   Ikon, atau teks tautan (mis. "Ubah" di frame I7). `primary`: kapsul oranye kecil (frame C4 "Posting").
 * @returns {JSX.Element}
 */
export default function AppHeader({
  title,
  onBack,
  backIcon = 'caret-left',
  backLabel,
  rightAction,
}) {
  const { colors, styles } = useTheme(makeStyles);
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {onBack ? (
          <PressFace
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={backLabel ?? texts.back}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Icon name={backIcon} size={24} />
          </PressFace>
        ) : null}
      </View>
      <View style={styles.title}>
        <AppText variant="headerTitle" align="center" maxScale={1.25} fit>
          {title}
        </AppText>
      </View>
      <View style={[styles.side, styles.sideRight]}>
        {rightAction ? (
          <PressFace
            onPress={rightAction.onPress}
            disabled={rightAction.disabled}
            accessibilityRole="button"
            accessibilityLabel={rightAction.label}
            accessibilityState={{ disabled: Boolean(rightAction.disabled) }}
            style={({ pressed }) => [
              rightAction.text ? styles.textButton : styles.iconButton,
              (pressed || rightAction.disabled) && styles.pressed,
            ]}
          >
            {rightAction.text && rightAction.primary ? (
              <View style={styles.pill}>
                <AppText variant="label" color={colors.onBright}>
                  {rightAction.text}
                </AppText>
              </View>
            ) : rightAction.text ? (
              <AppText color={colors.ink}>{rightAction.text}</AppText>
            ) : (
              <Icon name={rightAction.icon} size={24} />
            )}
          </PressFace>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  bar: {
    minHeight: headerHeight,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.panel,
    paddingHorizontal: space.s4,
  },
  /** Lebar minimum sama di kiri dan kanan supaya judul di tengah; kapsul "Posting" boleh lebih lebar. */
  side: {
    minWidth: minTouchSize + space.s4,
    alignItems: 'flex-start',
  },
  sideRight: {
    alignItems: 'flex-end',
  },
  title: {
    flex: 1,
  },
  iconButton: {
    width: minTouchSize,
    height: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textButton: {
    minWidth: minTouchSize,
    height: minTouchSize,
    paddingHorizontal: space.s12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.s16,
    borderRadius: radius.pill,
    backgroundColor: colors.action,
  },
  pressed: {
    opacity: 0.5,
  },
});
