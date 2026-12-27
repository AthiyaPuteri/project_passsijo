import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { minTouchSize, radius, space, useTheme } from '../../theme';
import AppText from './AppText';
import PressFace from './PressFace';

/**
 * Tombol aksi berbentuk kapsul, sama dengan tombol di web. Area tekan minimal 48 dp (keputusan 9A).
 * Keadaan disabled dan loading juga ditandai teks, tidak hanya warna.
 *
 * @param {object} props
 * @param {string} props.title Teks tombol.
 * @param {() => void} props.onPress Dipanggil saat ditekan.
 * @param {'primary'|'secondary'|'link'|'danger'} [props.variant='primary'] primary = mint, satu per layar.
 *   secondary = bergaris. link = teks tebal bergaris bawah tanpa latar. danger = bergaris merah.
 * @param {boolean} [props.disabled=false] Matikan tombol.
 * @param {boolean} [props.loading=false] Tampilkan indikator dan matikan tombol.
 * @param {string} [props.loadingTitle] Teks di samping indikator saat loading, mis. "Mengirim..." (frame I8).
 * @param {string} [props.accessibilityLabel] Label untuk pembaca layar. Default: title.
 * @param {boolean} [props.flex=false] Isi ruang yang tersisa di baris (bilah aksi).
 * @returns {JSX.Element}
 */
export default function Button({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  loadingTitle,
  accessibilityLabel,
  flex = false,
}) {
  const { colors, ripple, styles } = useTheme(makeStyles);
  const isInactive = disabled || loading;
  const isLink = variant === 'link';
  let textColor = colors.ink;
  if (variant === 'primary') textColor = disabled && !loading ? colors.ink2 : colors.onBright;
  else if (variant === 'danger') textColor = colors.loss;

  return (
    <PressFace
      android_ripple={ripple}
      onPress={onPress}
      disabled={isInactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isInactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        flex && styles.flex,
        styles[variant],
        pressed && !isInactive && (variant === 'primary' ? styles.primaryPressed : styles.pressed),
        // Saat loading warna tetap (frame I8 "Mengirim..."), hanya disabled yang memudar.
        disabled && !loading && (variant === 'primary' ? styles.primaryInactive : styles.inactive),
      ]}
    >
      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={textColor} />
          {loadingTitle ? (
            <AppText variant="bodyStrong" color={textColor}>
              {loadingTitle}
            </AppText>
          ) : null}
        </View>
      ) : (
        // Satu kata tidak boleh terbelah di tombol sempit, jadi mengecil; judul beberapa kata membungkus.
        <AppText
          variant={isLink ? 'label' : 'bodyStrong'}
          align="center"
          color={textColor}
          underline={isLink}
          fit={!isLink && !title.includes(' ')}
        >
          {title}
        </AppText>
      )}
    </PressFace>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    base: {
      minHeight: minTouchSize,
      minWidth: minTouchSize,
      overflow: 'hidden', // riak mengikuti bentuk kapsul
      paddingVertical: space.s8,
      paddingHorizontal: space.s20,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    flex: {
      flex: 1,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s8,
    },
    primary: {
      backgroundColor: colors.action,
    },
    primaryPressed: {
      backgroundColor: colors.actionPressed,
    },
    primaryInactive: {
      backgroundColor: colors.actionDisabled,
    },
    secondary: {
      backgroundColor: colors.panel,
      borderWidth: 1,
      borderColor: colors.ink3,
    },
    link: {
      paddingHorizontal: space.s12,
    },
    danger: {
      backgroundColor: colors.panel,
      borderWidth: 1,
      borderColor: colors.loss,
    },
    pressed: {
      opacity: 0.7,
    },
    inactive: {
      opacity: 0.5,
    },
  });
