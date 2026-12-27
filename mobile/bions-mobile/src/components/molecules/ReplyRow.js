import { Pressable, StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { space, useTheme } from '../../theme';
import { authorBadge, likeLabel, postModerationState, postTimeLine } from '../../utils/community';
import AppText from '../atoms/AppText';
import Avatar from '../atoms/Avatar';
import Badge from '../atoms/Badge';
import PostAction from './PostAction';

/**
 * Satu balasan (frame C2): avatar (ketuk untuk membuka profilnya), nama tebal dengan waktunya, isi, kepentingan penulis, lalu Suka · Laporkan.
 * Balasan yang disembunyikan moderator tampil sebagai keterangan, bukan isinya (lingkaran abu-abu).
 * Balasan saya yang masih ditinjau diberi keterangan amber dan belum punya aksi; balasan sendiri tidak bisa dilaporkan.
 *
 * @param {object} props
 * @param {import('../../services/communityService').CommunityPost} props.reply
 * @param {() => void} props.onLike
 * @param {boolean} [props.likeBusy=false]
 * @param {() => void} props.onReport
 * @param {(author: import('../../services/communityService').PostAuthor) => void} props.onOpenAuthor
 * @returns {JSX.Element}
 */
export default function ReplyRow({ reply, onLike, likeBusy = false, onReport, onOpenAuthor }) {
  const { colors, styles } = useTheme(makeStyles);
  const moderation = postModerationState(reply);
  if (moderation === 'hidden') {
    return (
      <View style={styles.row}>
        <View style={styles.placeholder} />
        <View style={styles.text}>
          <AppText variant="small" color={colors.ink3}>
            {texts.replyHiddenNote}
          </AppText>
        </View>
      </View>
    );
  }

  const name = reply.isMine ? texts.postYou : reply.author.displayName;
  const when = postTimeLine(reply);
  const badge = authorBadge(reply);
  const liked = reply.myReaction === 'LIKE';
  return (
    <View style={[styles.row, !moderation && styles.withActions]}>
      <Pressable
        onPress={() => onOpenAuthor(reply.author)}
        hitSlop={space.s8}
        accessibilityRole="button"
        accessibilityLabel={texts.profileOpen(reply.author.displayName)}
        style={({ pressed }) => [styles.author, pressed && styles.pressed]}
      >
        <Avatar name={reply.author.displayName} />
      </Pressable>
      <View style={styles.text}>
        <View style={styles.copy} accessible>
          <View style={styles.byline}>
            <AppText variant="label">{name}</AppText>
            <AppText variant="caption" color={colors.ink3}>
              {when}
            </AppText>
          </View>
          {badge ? <Badge label={badge} tone="active" /> : null}
          <AppText variant="small">{reply.content.body}</AppText>
          {reply.content.conflictDisclosure ? (
            <AppText variant="caption" color={colors.ink2}>
              {texts.postDisclosure(reply.content.conflictDisclosure)}
            </AppText>
          ) : null}
          {moderation === 'review' ? (
            <AppText variant="caption" color={colors.warning}>
              {texts.replyInReviewNote}
            </AppText>
          ) : null}
        </View>
        {moderation ? null : (
          <View style={styles.actions}>
            <PostAction
              icon={liked ? 'heart-fill' : 'heart'}
              iconColor={liked ? colors.primaryInk : colors.ink2}
              label={likeLabel(reply)}
              hint={texts.postLikeHint}
              onPress={onLike}
              disabled={likeBusy}
              selected={liked}
            />
            {reply.isMine ? null : <PostAction icon="flag" label={texts.postReport} onPress={onReport} />}
          </View>
        )}
      </View>
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  /** Frame C2 "Balasan": padding 12/20, avatar 36, jarak 12. */
  row: {
    flexDirection: 'row',
    gap: space.s12,
    paddingVertical: space.s12,
    paddingHorizontal: space.s20,
  },
  placeholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.disabled,
  },
  /** Baris aksi sudah setinggi 48, jadi tidak perlu jarak bawah lagi. */
  withActions: {
    paddingBottom: 0,
  },
  author: {
    alignSelf: 'flex-start',
  },
  pressed: {
    opacity: 0.6,
  },
  text: {
    flex: 1,
  },
  copy: {
    gap: space.s4,
  },
  byline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.s8,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space.s16,
  },
});
