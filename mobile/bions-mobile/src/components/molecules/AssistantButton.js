import { Platform, StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { assistantButtonSize, radius, space, useTheme } from '../../theme';
import Icon from '../atoms/Icon';
import PressFace from '../atoms/PressFace';

/**
 * Tombol bulat Asisten belajar AI yang mengambang di kanan bawah, sama dengan tombol di web.
 *
 * @param {{ onPress: () => void }} props
 * @returns {JSX.Element}
 */
export default function AssistantButton({ onPress }) {
  const { colors, ripple, styles } = useTheme(makeStyles);
  return (
    <View style={styles.place}>
      <PressFace
        android_ripple={ripple}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={texts.assistantTitle}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Icon name="smart-toy" size={28} color={colors.onBright} />
      </PressFace>
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    place: {
      position: 'absolute',
      right: space.s16,
      bottom: space.s16,
      borderRadius: radius.pill,
      backgroundColor: colors.action,
      ...Platform.select({
        ios: { shadowColor: colors.scrim, shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
        android: { elevation: 4 },
      }),
    },
    button: {
      width: assistantButtonSize,
      height: assistantButtonSize,
      overflow: 'hidden', // riak mengikuti bentuk bulat
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      backgroundColor: colors.actionPressed,
    },
  });
