import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';
import BottomSheet from './BottomSheet';

const STEP_ICONS = ['paper-plane-right', 'check-circle', 'calendar-blank'];

/**
 * Lembar "Setelah order dikirim" (frame I7b): tiga langkah Diterima → Terisi → Settle,
 * masing-masing dengan ikon dan keterangan waktu. Dibuka dari baris "Apa yang terjadi setelah dikirim?" di Tinjau.
 *
 * @param {object} props
 * @param {boolean} props.visible
 * @param {() => void} props.onClose
 * @param {Array<{ text: string, when: string }>} props.steps
 * @returns {JSX.Element}
 */
export default function WhatNextSheet({ visible, onClose, steps }) {
  const { colors } = useTheme();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={texts.whatNextSheetTitle}>
      <View style={styles.list}>
        {steps.map((step, index) => (
          <View key={step.text} style={styles.step} accessible accessibilityLabel={`${step.text}. ${step.when}`}>
            <Icon name={STEP_ICONS[index] ?? 'check-circle'} size={20} color={colors.ink} />
            <View style={styles.text}>
              <AppText>{step.text}</AppText>
              <AppText variant="caption" color={colors.ink3}>
                {step.when}
              </AppText>
            </View>
          </View>
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: space.s20,
    paddingTop: space.s4,
    paddingBottom: space.s8,
  },
  step: {
    flexDirection: 'row',
    gap: space.s12,
  },
  text: {
    flex: 1,
    gap: space.s4,
  },
});
