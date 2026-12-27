import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { minTouchSize, radius, space, textStyle, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Button from '../atoms/Button';
import Icon from '../atoms/Icon';
import PressFace from '../atoms/PressFace';
import PresetChips from './PresetChips';

/** Tinggi kotak isian angka. */
const BOX_HEIGHT = 68;
/** Diameter tombol kurang/tambah; area tekan diperluas ke 48 lewat hitSlop. */
const STEP_SIZE = 40;

/**
 * Isian angka dengan tombol kurang/tambah dan pilihan cepat (frame I5, S6; Status=Normal/Fokus/Galat).
 * Nilai tetap string; parsing dan validasi ada di utils/orderValidation.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {string|null} [props.aside] Keterangan kecil di kanan label, mis. "= 100 lembar".
 * @param {string} props.value Teks yang ditampilkan (sudah diformat, mis. "5.500").
 * @param {(text: string) => void} props.onChangeText
 * @param {() => void} props.onDecrease
 * @param {() => void} props.onIncrease
 * @param {string} props.unit Satuan di bawah angka, mis. "per lembar" atau "lot".
 * @param {Array<{ key: string, label: string, isActive: boolean, onPress: () => void }>} [props.presets]
 * @param {string} [props.presetsLabel] Label kelompok pilihan cepat untuk pembaca layar.
 * @param {string|null} [props.help] Teks bantuan saat tidak ada error.
 * @param {string|null} [props.error] Pesan error (role alert, ikon + teks, tidak hanya warna).
 * @param {boolean} [props.editable=true]
 * @param {import('react').Ref<TextInput>} [props.inputRef]
 * @param {{ label: string, hint: string, onPress: () => void }} [props.next] Pindah ke isian berikutnya: tombol
 *   keyboard dan, selama kolom ini diisi, tombol di layar (keyboard angka iPhone tidak punya tombol itu).
 * @returns {JSX.Element}
 */
export default function StepperField({
  label,
  aside = null,
  value,
  onChangeText,
  onDecrease,
  onIncrease,
  unit,
  presets = [],
  presetsLabel,
  help,
  error,
  editable = true,
  inputRef,
  next,
}) {
  const { colors, styles, textScale } = useTheme(makeStyles);
  const [isFocused, setFocused] = useState(false);
  const borderColor = error ? colors.loss : isFocused ? colors.primary : colors.line;

  return (
    <View style={styles.wrapper}>
      <View style={styles.labelRow}>
        <AppText variant="label" color={colors.ink}>
          {label}
        </AppText>
        {aside ? (
          <AppText variant="caption" color={colors.ink3} align="right">
            {aside}
          </AppText>
        ) : null}
      </View>

      <View style={[styles.box, { borderColor }]}>
        <StepButton icon="minus" label={texts.decrease(label)} onPress={onDecrease} disabled={!editable} />
        <View style={styles.center}>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            returnKeyType={next ? 'next' : 'done'}
            onSubmitEditing={next?.onPress}
            submitBehavior={next ? 'submit' : 'blurAndSubmit'}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            keyboardType="number-pad"
            editable={editable}
            selectTextOnFocus
            placeholder="0"
            placeholderTextColor={colors.ink3}
            accessibilityLabel={`${label}, ${unit}`}
            accessibilityHint={error ?? help ?? undefined}
            style={[textStyle('title', textScale), styles.input]}
          />
          <AppText variant="caption" color={colors.ink3} align="center">
            {unit}
          </AppText>
        </View>
        <StepButton icon="plus" label={texts.increase(label)} onPress={onIncrease} disabled={!editable} />
      </View>

      {next ? (
        <View style={styles.chipsRow}>
          <View style={styles.chips}>
            <PresetChips label={presetsLabel} items={presets} disabled={!editable} />
          </View>
          {isFocused ? (
            <Button variant="link" title={next.label} accessibilityLabel={next.hint} onPress={next.onPress} />
          ) : null}
        </View>
      ) : (
        <PresetChips label={presetsLabel} items={presets} disabled={!editable} />
      )}

      {error ? (
        <View style={styles.message} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Icon name="warning-circle" size={16} color={colors.loss} />
          <View style={styles.messageText}>
            <AppText variant="caption" color={colors.loss}>
              {error}
            </AppText>
          </View>
        </View>
      ) : help ? (
        <AppText variant="caption" color={colors.ink3}>
          {help}
        </AppText>
      ) : null}
    </View>
  );
}

/** Tombol bulat 40 dp berlatar teal muda; area tekan 48 dp lewat hitSlop. */
function StepButton({ icon, label, onPress, disabled }) {
  const { colors, styles } = useTheme(makeStyles);
  return (
    <PressFace
      onPress={onPress}
      disabled={disabled}
      hitSlop={(minTouchSize - STEP_SIZE) / 2}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [styles.stepButton, (pressed || disabled) && styles.pressed]}
    >
      <Icon name={icon} size={20} color={colors.primaryInk} />
    </PressFace>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  wrapper: {
    gap: space.s8,
  },
  labelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: space.s12,
    rowGap: space.s4,
  },
  box: {
    minHeight: BOX_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.s12,
    borderWidth: 1.5,
    borderRadius: radius.r12,
    backgroundColor: colors.bg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
  },
  input: {
    alignSelf: 'stretch',
    padding: 0,
    textAlign: 'center',
    color: colors.ink,
  },
  stepButton: {
    width: STEP_SIZE,
    height: STEP_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  pressed: {
    opacity: 0.5,
  },
  chipsRow: {
    minHeight: minTouchSize, // tidak bergeser saat tombolnya muncul
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    marginRight: -space.s12, // tombol tautan punya jarak dalam sendiri
  },
  chips: {
    flex: 1,
  },
  message: {
    flexDirection: 'row',
    gap: space.s8,
  },
  messageText: {
    flex: 1,
  },
});
