import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useInstrumentDirectory } from '../../hooks/useCommunityData';
import { texts } from '../../i18n/texts';
import { minTouchSize, space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Icon from '../atoms/Icon';
import Loading from '../atoms/Loading';
import Skeleton from '../atoms/Skeleton';
import BottomSheet from './BottomSheet';
import FilterField from './FilterField';
import InlineError from './InlineError';

/**
 * Lembar "Tautkan saham" (frame C4): saring daftar pasar simulasi yang sudah dimuat (maks. 100), centang
 * sampai `max` saham.
 *
 * @param {object} props
 * @param {boolean} props.visible
 * @param {string[]} props.selected Kode saham yang sudah ditautkan.
 * @param {number} props.max
 * @param {(symbols: string[]) => void} props.onChange
 * @param {() => void} props.onClose
 * @returns {JSX.Element}
 */
export default function StockPickerSheet({ visible, selected, max, onChange, onClose }) {
  const { colors, styles } = useTheme(makeStyles);
  const directory = useInstrumentDirectory(visible);
  const [filter, setFilter] = useState('');
  const isFull = selected.length >= max;

  const items = useMemo(() => {
    const query = filter.trim().toUpperCase();
    const all = directory.data ?? [];
    return query ? all.filter((item) => item.symbol.includes(query) || item.name.toUpperCase().includes(query)) : all;
  }, [directory.data, filter]);

  const toggle = (symbol) => {
    if (selected.includes(symbol)) onChange(selected.filter((item) => item !== symbol));
    else if (!isFull) onChange([...selected, symbol]);
  };

  let body;
  if (!directory.data && directory.error) {
    body = <InlineError title={texts.stockPickerError} error={directory.error} onRetry={directory.refetch} />;
  } else if (!directory.data) {
    body = (
      <Loading style={styles.skeleton}>
        <Skeleton width="70%" height={16} />
        <Skeleton width="60%" height={16} />
      </Loading>
    );
  } else {
    body = (
      <FlatList
        style={styles.list}
        data={items}
        keyExtractor={(item) => String(item.instrumentId)}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <AppText variant="small" color={colors.ink3}>
            {texts.stockPickerEmpty}
          </AppText>
        }
        renderItem={({ item }) => {
          const checked = selected.includes(item.symbol);
          const disabled = !checked && isFull;
          return (
            <Pressable
              onPress={() => toggle(item.symbol)}
              disabled={disabled}
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled }}
              accessibilityLabel={`${item.symbol}, ${item.name}`}
              style={({ pressed }) => [styles.row, (pressed || disabled) && styles.dim]}
            >
              <View style={[styles.box, checked && styles.boxChecked]}>
                {checked ? <Icon name="check" size={14} color={colors.panel} /> : null}
              </View>
              <View style={styles.text}>
                <AppText variant="label">{item.symbol}</AppText>
                <AppText variant="caption" color={colors.ink3} numberOfLines={1}>
                  {item.name}
                </AppText>
              </View>
            </Pressable>
          );
        }}
      />
    );
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title={texts.stockPickerTitle} closeLabel={texts.stockPickerDone}>
      <FilterField
        value={filter}
        onChangeText={setFilter}
        placeholder={texts.stockPickerSearch}
        label={texts.stockPickerSearch}
      />
      <AppText variant="caption" color={isFull ? colors.warning : colors.ink3}>
        {isFull ? texts.stockPickerFull(max) : texts.composeLinkedStocks(selected.length, max)}
      </AppText>
      {body}
    </BottomSheet>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  list: {
    maxHeight: 300,
  },
  skeleton: {
    gap: space.s8,
  },
  row: {
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    paddingVertical: space.s4,
  },
  dim: {
    opacity: 0.5,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.ink3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  text: {
    flex: 1,
  },
});
