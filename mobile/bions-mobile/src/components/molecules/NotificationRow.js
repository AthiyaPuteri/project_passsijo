import { Pressable, StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { space, useTheme } from '../../theme';
import { formatNotificationTime, notificationIcon } from '../../utils/notifications';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';

/**
 * Satu baris notifikasi, seperti di web. Belum dibaca: garis teal di kiri, latar teal muda, judul tebal, dan label
 * "Belum dibaca"; sudah dibaca: latar kartu.
 * Judul dan isi dari server (sudah dalam bahasa pengguna); app tidak menyusun ulang teksnya.
 *
 * @param {object} props
 * @param {import('../../services/notificationService').AppNotification} props.notification
 * @param {boolean} props.isRead Sudah dibaca menurut server (readAt atau dikonfirmasi barusan).
 * @param {boolean} props.canOpen Tautan menuju halaman yang ada di app.
 * @param {(notification: any) => void} props.onPress
 * @returns {JSX.Element}
 */
export default function NotificationRow({ notification, isRead, canOpen, onPress }) {
  const { colors, ripple, styles } = useTheme(makeStyles);
  const when = formatNotificationTime(notification.createdAt, texts.yesterday);
  const label = [isRead ? null : texts.unreadBadge, notification.title, notification.body, when]
    .filter(Boolean)
    .join('. ');
  return (
    <Pressable
      android_ripple={ripple}
      onPress={() => onPress(notification)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={canOpen ? texts.notificationOpenHint : texts.notificationReadHint}
      style={({ pressed }) => [styles.row, !isRead && styles.unread, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Icon name={notificationIcon(notification)} size={22} color={colors.primaryInk} />
      </View>
      <View style={styles.text}>
        <AppText variant={isRead ? 'body' : 'bodyStrong'}>{notification.title}</AppText>
        {notification.body ? (
          <AppText variant="small" color={colors.ink2} numberOfLines={3}>
            {notification.body}
          </AppText>
        ) : null}
        <AppText variant="caption" color={colors.ink3}>
          {when}
        </AppText>
        {isRead ? null : (
          <AppText variant="captionStrong" color={colors.primaryInk}>
            {texts.unreadBadge}
          </AppText>
        )}
      </View>
      {canOpen ? (
        <View style={styles.caret}>
          <Icon name="caret-right" size={16} color={colors.ink3} />
        </View>
      ) : null}
    </Pressable>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  /** Frame H2: padding 16/20, jarak ikon–teks 12, tinggi minimal di atas 48 dp. */
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.s12,
    paddingVertical: space.s16,
    paddingHorizontal: space.s20,
    backgroundColor: colors.panel,
  },
  unread: {
    backgroundColor: colors.primarySoft,
  },
  pressed: {
    opacity: 0.7,
  },
  icon: {
    paddingTop: 1,
  },
  text: {
    flex: 1,
    gap: space.s4,
  },
  caret: {
    alignSelf: 'center',
  },
});
