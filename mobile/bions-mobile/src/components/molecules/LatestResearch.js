import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { cardMargin, radius, space, useTheme } from '../../theme';
import { researchByline } from '../../utils/research';
import AppText from '../atoms/AppText';
import ResearchCover from './ResearchCover';
import SectionBody from './SectionBody';
import SectionCard from './SectionCard';

/** Lebar kartu paling besar, dan bagian kartu berikutnya yang tetap terlihat sebagai tanda bisa digeser. */
const WIDEST_CARD = 280;
const PEEK = 48;

/**
 * Kartu "Riset terbaru" di Beranda: sampul, judul, lalu penerbit, tanggal terbit, dan versinya. Digeser ke samping;
 * lebar tiap kartu mengikuti lebar layar.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('../../hooks/useResearchData').useLatestResearch>} props.query
 * @param {(item: any) => void} props.onOpen
 * @param {() => void} props.onSeeAll
 * @returns {JSX.Element}
 */
export default function LatestResearch({ query, onOpen, onSeeAll }) {
  const { colors, ripple, styles } = useTheme(makeStyles);
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(WIDEST_CARD, width - 2 * cardMargin - PEEK);
  return (
    <SectionCard
      title={texts.researchLatest}
      linkLabel={texts.researchAll}
      onPressLink={onSeeAll}
    >
      <SectionBody query={query} errorTitle={texts.researchErrorTitle} emptyText={texts.researchEmptyBody}>
        {(items) => (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.content}>
            {items.map((item, index) => (
              <Pressable
                key={item.documentId}
                android_ripple={ripple}
                onPress={() => onOpen(item)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.item,
                  { width: cardWidth },
                  index < items.length - 1 && styles.spaced,
                  pressed && styles.pressed,
                ]}
              >
                <ResearchCover documentType={item.documentType} />
                <View style={styles.text}>
                  <AppText variant="bodyStrong" numberOfLines={3}>
                    {item.title}
                  </AppText>
                  <AppText variant="small" color={colors.ink2}>
                    {researchByline(item)}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </SectionBody>
    </SectionCard>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    content: {
      paddingVertical: space.s8,
      paddingHorizontal: space.s20,
    },
    item: {
      borderRadius: radius.r12,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
      overflow: 'hidden',
    },
    spaced: {
      marginRight: space.s12,
    },
    text: {
      gap: space.s4,
      padding: space.s12,
    },
    pressed: {
      opacity: 0.7,
    },
  });
