import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { minTouchSize, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';
import BottomSheet from './BottomSheet';

/**
 * Baris "Jenis order: Limit, berlaku hari ini" di ringkasan form order, dengan tombol info yang membuka lembar penjelasan
 * (frame I5, I5b, I12a). Hanya LIMIT + DAY yang didukung.
 *
 * @returns {JSX.Element}
 */
export default function OrderTypeField() {
  const { colors } = useTheme();
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <View style={styles.row}>
        <View style={styles.flex}>
          <AppText color={colors.ink3}>{texts.orderTypeLabel}</AppText>
        </View>
        <AppText align="right">{texts.orderTypeValue}</AppText>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={texts.orderTypeInfo}
          style={({ pressed }) => [styles.infoButton, pressed && styles.pressed]}
        >
          <Icon name="info" size={20} color={colors.ink} />
        </Pressable>
      </View>

      <BottomSheet
        visible={isOpen}
        onClose={() => setOpen(false)}
        title={texts.orderTypeValue}
        closeLabel={texts.understood}
      >
        <AppText>{texts.orderTypeBody}</AppText>
        <AppText color={colors.ink2}>{texts.orderTypeDetail}</AppText>
        <AppText variant="small" color={colors.ink3}>
          {texts.orderTypeOnly}
        </AppText>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s4,
  },
  flex: {
    flex: 1,
  },
  infoButton: {
    width: minTouchSize,
    height: minTouchSize,
    marginRight: -space.s12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.5,
  },
});
