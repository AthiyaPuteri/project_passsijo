import { StyleSheet, View } from 'react-native';
import { radius, space, useTheme } from '../../theme';
import { postSections } from '../../utils/community';
import AppText from '../atoms/AppText';

/** Di feed tiap bagian dipotong; lengkapnya ada di halaman postingan. */
const FEED_LINES = 3;

/**
 * Tesis, bukti, risiko, jangka waktu, dan kepentingan penulis, terpisah dari isi postingan supaya pendapat, bukti,
 * dan kepentingan tidak tercampur (sama dengan kotak di kartu postingan web).
 *
 * @param {object} props
 * @param {import('../../services/communityService').CommunityPost} props.post
 * @param {boolean} [props.short=false] Feed: paling banyak tiga baris per bagian.
 * @returns {JSX.Element | null}
 */
export default function PostSections({ post, short = false }) {
  const { colors, styles } = useTheme(makeStyles);
  const sections = postSections(post);
  if (sections.length === 0) return null;
  return (
    <View style={styles.box}>
      {sections.map((section) => (
        <View key={section.key}>
          <AppText variant="label">{section.label}</AppText>
          <AppText variant="small" color={colors.ink2} numberOfLines={short ? FEED_LINES : undefined}>
            {section.text}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    box: {
      gap: space.s8,
      padding: space.s12,
      borderRadius: radius.r8,
      backgroundColor: colors.bg,
    },
  });
