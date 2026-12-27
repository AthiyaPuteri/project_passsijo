import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Avatar from '../atoms/Avatar';
import SectionHeader from './SectionHeader';

/**
 * Penulis satu versi riset beserta pengungkapan konflik kepentingan (data ResearchAuthor; tidak ada di frame L2,
 * ditambahkan karena pengungkapan wajib terbaca).
 *
 * @param {object} props
 * @param {import('../../services/researchService').ResearchAuthor[]} props.authors
 * @returns {JSX.Element}
 */
export default function ResearchAuthors({ authors }) {
  const { colors } = useTheme();
  return (
    <View>
      <SectionHeader title={texts.researchAuthorsTitle} />
      <View style={styles.list}>
        {authors.map((author) => {
          const role = texts.researchAuthorRole[author.role] ?? author.role;
          return (
            <View key={`${author.authorId}-${author.role}`} style={styles.row}>
              <Avatar name={author.displayName} />
              <View style={styles.text}>
                <AppText variant="small">{author.displayName}</AppText>
                <AppText variant="caption" color={colors.ink3}>
                  {[role, author.organization].filter(Boolean).join(', ')}
                </AppText>
                {author.conflictDisclosure ? (
                  <AppText variant="caption" color={colors.ink2}>
                    {texts.researchDisclosure(author.conflictDisclosure)}
                  </AppText>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingTop: space.s8,
    paddingBottom: space.s16,
    paddingHorizontal: space.s20,
    gap: space.s16,
  },
  row: {
    flexDirection: 'row',
    gap: space.s12,
  },
  text: {
    flex: 1,
    gap: space.s4,
  },
});
