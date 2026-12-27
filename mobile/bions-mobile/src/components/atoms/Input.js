import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { inputHeight, radius, space, textStyle, useTheme } from '../../theme';
import AppText from './AppText';
import Icon from './Icon';

/**
 * Kolom isian dengan label dan pesan error. Tinggi minimal 52 dp.
 * Nilai disimpan sebagai string (harga dan lot diparse di utils, bukan di sini).
 *
 * @param {object} props
 * @param {string} props.label Label di atas kolom.
 * @param {string} props.value Nilai saat ini (string).
 * @param {(text: string) => void} props.onChangeText Dipanggil saat teks berubah.
 * @param {'default'|'numeric'} [props.keyboardType='default'] Gunakan numeric untuk harga dan lot.
 * @param {string} [props.placeholder] Teks petunjuk.
 * @param {boolean} [props.secureTextEntry=false] Sembunyikan isi (password), dengan tombol mata untuk melihatnya.
 * @param {'none'|'sentences'} [props.autoCapitalize='sentences'] Huruf besar otomatis.
 * @param {boolean} [props.editable=true] Matikan isian saat mengirim.
 * @param {() => void} [props.onSubmitEditing] Tombol selesai di keyboard.
 * @param {string} [props.hint] Aturan pengisian di bawah kolom; diganti pesan error bila ada.
 * @param {string} [props.error] Pesan error. Bila ada, ditampilkan dengan role alert.
 * @returns {JSX.Element}
 */
export default function Input({
  label,
  value,
  onChangeText,
  keyboardType = 'default',
  placeholder,
  secureTextEntry = false,
  autoCapitalize = 'sentences',
  editable = true,
  onSubmitEditing,
  hint,
  error,
}) {
  const { colors, styles, textScale } = useTheme(makeStyles);
  const [isShown, setShown] = useState(false);
  return (
    <View style={styles.wrapper}>
      <AppText variant="small" color={colors.ink2}>
        {label}
      </AppText>
      <View>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          placeholder={placeholder}
          secureTextEntry={secureTextEntry && !isShown}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          editable={editable}
          onSubmitEditing={onSubmitEditing}
          placeholderTextColor={colors.ink3}
          accessibilityLabel={label}
          accessibilityHint={hint}
          style={[
            textStyle('body', textScale),
            styles.input,
            secureTextEntry && styles.inputWithEye,
            error ? styles.inputError : null,
          ]}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setShown((shown) => !shown)}
            accessibilityRole="button"
            accessibilityLabel={isShown ? texts.hidePassword : texts.showPassword}
            style={({ pressed }) => [styles.eye, pressed && styles.pressed]}
          >
            <Icon name={isShown ? 'eye-slash' : 'eye'} size={24} color={colors.ink2} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View accessibilityRole="alert">
          <AppText variant="caption" color={colors.loss}>
            {error}
          </AppText>
        </View>
      ) : hint ? (
        <AppText variant="caption" color={colors.ink3}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  /** Frame A1: jarak label ke kotak 8. */
  wrapper: {
    gap: space.s8,
  },
  input: {
    minHeight: inputHeight,
    paddingHorizontal: space.s16,
    borderWidth: 1,
    borderColor: colors.ink3,
    borderRadius: radius.r12,
    backgroundColor: colors.panel,
    color: colors.ink,
  },
  inputWithEye: {
    paddingRight: inputHeight,
  },
  /** Di dalam tepi kanan kolom, setinggi kolom. */
  eye: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: inputHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  inputError: {
    borderColor: colors.loss,
  },
});
