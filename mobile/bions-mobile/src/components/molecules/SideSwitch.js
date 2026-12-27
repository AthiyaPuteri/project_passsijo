import { texts } from '../../i18n/texts';
import { useTheme } from '../../theme';
import SegmentedControl from './SegmentedControl';

/**
 * Pilihan sisi order di form (frame I5/I12a): Beli hijau, Jual merah, sama dengan form order di web.
 *
 * @param {object} props
 * @param {'BUY'|'SELL'} props.value
 * @param {(side: 'BUY'|'SELL') => void} props.onChange
 * @param {boolean} [props.disabled=false]
 * @returns {JSX.Element}
 */
export default function SideSwitch({ value, onChange, disabled = false }) {
  const { colors } = useTheme();
  return (
    <SegmentedControl
      label={texts.sideLabel}
      items={[
        { key: 'BUY', label: texts.sideBuy, color: colors.gain },
        { key: 'SELL', label: texts.sideSell, color: colors.loss },
      ]}
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
  );
}
