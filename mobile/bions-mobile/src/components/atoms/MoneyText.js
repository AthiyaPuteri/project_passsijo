import { texts } from '../../i18n/texts';
import { useLanguage } from '../../theme';
import { formatRupiah, HIDDEN_MONEY } from '../../utils/money';
import AppText from './AppText';

/**
 * Satu-satunya tempat format Rupiah di UI (guide §4.3). Nilai tidak sah → "Belum tersedia",
 * tidak pernah Rp0 palsu (guide §11.3).
 *
 * @param {object} props
 * @param {string|null|undefined} props.value String uang dari server, mis. "15293822.00".
 * @param {string} [props.variant="body"] Preset tipografi.
 * @param {string} [props.color]
 * @param {boolean} [props.signed=false] Tampilkan + untuk nilai positif.
 * @param {boolean} [props.hidden=false] Sembunyikan angka (guard privasi), termasuk warna untung/ruginya.
 * @param {string} [props.hiddenColor] Warna selama disembunyikan, untuk latar gelap.
 * @returns {JSX.Element}
 */
export default function MoneyText({ value, variant = 'body', color, signed = false, hidden = false, hiddenColor }) {
  useLanguage();
  if (hidden) {
    return (
      <AppText variant={variant} color={hiddenColor} accessibilityLabel={texts.balanceHidden}>
        {HIDDEN_MONEY}
      </AppText>
    );
  }
  const formatted = formatRupiah(value, { signed });
  return (
    <AppText variant={variant} color={color} fit>
      {formatted ?? texts.notAvailable}
    </AppText>
  );
}
