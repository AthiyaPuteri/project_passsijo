import { View } from 'react-native';
import { space } from '../../theme';
import Card from '../atoms/Card';
import SectionHeader from './SectionHeader';

/**
 * Kartu satu bagian halaman: judul (dengan keterangan atau tautan) lalu isinya. Isi berupa baris yang mengatur
 * padding samping sendiri (20), supaya latar baris yang ditekan mengisi seluruh lebar kartu.
 *
 * @param {object} props
 * @param {string} props.title
 * @param {string} [props.meta]
 * @param {string} [props.linkLabel]
 * @param {() => void} [props.onPressLink]
 * @param {boolean} [props.inset=true] false bila pemanggil sudah memberi jarak dari tepi layar.
 * @param {import('react').ReactNode} props.children
 * @returns {JSX.Element}
 */
export default function SectionCard({ title, meta, linkLabel, onPressLink, inset = true, children }) {
  return (
    <Card flush inset={inset}>
      <SectionHeader title={title} meta={meta} linkLabel={linkLabel} onPressLink={onPressLink} />
      <View style={{ paddingBottom: space.s12 }}>{children}</View>
    </Card>
  );
}
