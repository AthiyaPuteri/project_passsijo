import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { space, useLanguage, useTheme } from '../../theme';
import { postTimeLine, sponsorLabel } from '../../utils/community';
import AppText from '../atoms/AppText';
import Avatar from '../atoms/Avatar';
import Badge from '../atoms/Badge';
import Icon from '../atoms/Icon';
import Divider from './Divider';
import SectionBody from './SectionBody';
import SectionCard from './SectionCard';

/**
 * Kartu "Diskusi komunitas" di Beranda: postingan terbit terbaru. Tiap postingan disusun seperti kartu di tab Komunitas:
 * baris penulis (avatar, nama, waktu), lalu label bersponsor, judul, isi (dipotong), dan jumlah balasan selebar kartu.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('../../hooks/useCommunityData').useLatestPosts>} props.query
 * @param {(post: import('../../services/communityService').CommunityPost) => void} props.onOpen
 * @param {() => void} props.onSeeAll
 * @returns {JSX.Element}
 */
export default function LatestPosts({ query, onOpen, onSeeAll }) {
  useLanguage();
  return (
    <SectionCard
      title={texts.communityLatestTitle}
      linkLabel={texts.communityOpen}
      onPressLink={onSeeAll}
    >
      <SectionBody query={query} errorTitle={texts.communityErrorTitle} emptyText={texts.communityEmptyTitle}>
        {(posts) =>
          posts.map((post, index) => (
            <Fragment key={post.postId}>
              {index > 0 ? <Divider /> : null}
              <LatestPost post={post} onOpen={onOpen} />
            </Fragment>
          ))
        }
      </SectionBody>
    </SectionCard>
  );
}

function LatestPost({ post, onOpen }) {
  const { colors, styles } = useTheme(makeStyles);
  const sponsor = sponsorLabel(post);
  return (
    <Pressable
      onPress={() => onOpen(post)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.post, pressed && styles.pressed]}
    >
      <View style={styles.author}>
        <Avatar name={post.author.displayName} />
        <View style={styles.flex}>
          <AppText variant="label" numberOfLines={1}>
            {post.isMine ? texts.postYou : post.author.displayName}
          </AppText>
          <AppText variant="caption" color={colors.ink3}>
            {postTimeLine(post)}
          </AppText>
        </View>
      </View>
      {sponsor ? <Badge label={sponsor} tone="warning" /> : null}
      <View style={styles.content}>
        {post.content.title ? (
          <AppText variant="bodyStrong" numberOfLines={2}>
            {post.content.title}
          </AppText>
        ) : null}
        <AppText numberOfLines={post.content.title ? 2 : 3}>{post.content.body}</AppText>
      </View>
      <View style={styles.replies}>
        <Icon name="chat-circle" size={16} color={colors.ink2} />
        <AppText variant="small" color={colors.ink2}>
          {texts.repliesTitle(post.replyCount ?? 0)}
        </AppText>
      </View>
    </Pressable>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    post: {
      gap: space.s8,
      paddingVertical: space.s16,
      paddingHorizontal: space.s20,
    },
    author: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s12,
    },
    flex: {
      flex: 1,
    },
    content: {
      gap: space.s4,
    },
    replies: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s4,
    },
    pressed: {
      backgroundColor: colors.bg,
    },
  });
