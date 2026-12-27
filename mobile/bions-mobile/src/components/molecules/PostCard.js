import { Pressable, StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { cardMargin, minTouchSize, radius, space, useTheme } from '../../theme';
import {
  authorBadge,
  authorSpokenLabel,
  likeLabel,
  postDetailLine,
  postFiles,
  postModerationState,
  postSpokenLabel,
  postTimeLine,
  sponsorLabel,
} from '../../utils/community';
import AppText from '../atoms/AppText';
import Avatar from '../atoms/Avatar';
import Badge from '../atoms/Badge';
import StatusPill from '../atoms/StatusPill';
import SymbolChip from '../atoms/SymbolChip';
import PostAction from './PostAction';
import PostPicture from './PostPicture';
import PostResearchLinks from './PostResearchLinks';
import PostSections from './PostSections';

/**
 * Kartu postingan (frame C1 feed, C2 detail): avatar + nama + waktu, judul dan isi teks biasa, bagian terpisah
 * (tesis, bukti, risiko, kepentingan penulis), riset yang dirujuk, chip saham dan topik, gambar, lalu
 * Suka · Balas · Laporkan (ikon + teks). Label bersponsor selalu tampil di bawah nama penulis.
 * - Ketuk baris penulis membuka profilnya; ketuk isi membuka postingannya.
 * - Postingan saya yang ditinjau: label "Menunggu tinjauan" + kotak keterangan, tanpa aksi.
 * - Postingan saya yang disembunyikan moderator: keterangan, tanpa aksi.
 * - Tulisan sendiri tidak punya tombol Laporkan (server menolak CANNOT_REPORT_OWN_POST).
 *
 * @param {object} props
 * @param {import('../../services/communityService').CommunityPost} props.post
 * @param {'feed'|'detail'} [props.variant='feed']
 * @param {import('react').ReactNode} [props.authorAction] Mis. tombol "Ikuti" (detail).
 * @param {() => void} [props.onOpen] Feed: ketuk isi untuk membuka detail.
 * @param {(author: import('../../services/communityService').PostAuthor) => void} [props.onOpenAuthor] Tanpa ini
 *   (halaman profil penulisnya sendiri) baris penulis membuka postingan.
 * @param {() => void} props.onLike
 * @param {boolean} [props.likeBusy=false] Kunci tombol suka sampai server menjawab.
 * @param {() => void} props.onReply
 * @param {() => void} props.onReport
 * @param {(symbol: string) => (() => void) | null} props.symbolAction Aksi chip saham; null bila saham tidak dikenal.
 * @param {(link: import('../../services/communityService').ResearchLink) => void} props.onOpenResearch
 * @returns {JSX.Element}
 */
export default function PostCard({
  post,
  variant = 'feed',
  authorAction,
  onOpen,
  onOpenAuthor,
  onLike,
  likeBusy = false,
  onReply,
  onReport,
  symbolAction,
  onOpenResearch,
}) {
  const { colors, styles } = useTheme(makeStyles);
  const moderation = postModerationState(post);
  const name = post.isMine ? texts.postYou : post.author.displayName;
  const when = variant === 'detail' ? postDetailLine(post) : postTimeLine(post);
  const liked = post.myReaction === 'LIKE';
  const badge = authorBadge(post);
  const sponsor = sponsorLabel(post);
  const { picture, otherFiles } = postFiles(post);
  const symbols = post.symbols ?? [];
  const topics = post.topics ?? [];
  const pressAuthor = onOpenAuthor ? () => onOpenAuthor(post.author) : onOpen;

  const authorRow = (
    <View style={styles.author}>
      <Pressable
        onPress={pressAuthor}
        disabled={!pressAuthor}
        accessibilityRole={pressAuthor ? 'button' : 'text'}
        accessibilityLabel={authorSpokenLabel(post, name, when)}
        accessibilityHint={onOpenAuthor ? texts.profileOpenHint : undefined}
        style={({ pressed }) => [styles.authorLink, pressed && styles.pressed]}
      >
        <Avatar name={post.author.displayName} />
        <View style={styles.flex}>
          <AppText variant="label" numberOfLines={1}>
            {name}
          </AppText>
          <AppText variant="caption" color={colors.ink3}>
            {when}
          </AppText>
          {badge || sponsor ? (
            <View style={styles.badges}>
              {badge ? <Badge label={badge} tone="active" /> : null}
              {sponsor ? <Badge label={sponsor} tone="warning" /> : null}
            </View>
          ) : null}
        </View>
      </Pressable>
      {moderation === 'review' ? (
        <StatusPill label={texts.postInReview} tone="waiting" icon="hourglass-medium" />
      ) : null}
      {moderation ? null : authorAction}
    </View>
  );

  const content = (
    <View style={styles.content}>
      {post.content.title ? <AppText variant="section">{post.content.title}</AppText> : null}
      <AppText>{post.content.body}</AppText>
      {moderation ? (
        <View style={styles.note}>
          <AppText variant="small" color={colors.warning}>
            {moderation === 'review' ? texts.postInReviewNote : texts.postHiddenNote}
          </AppText>
        </View>
      ) : null}
      <PostSections post={post} short={variant === 'feed'} />
    </View>
  );

  return (
    <View style={[styles.card, moderation && styles.cardEnd]}>
      {authorRow}
      {onOpen ? (
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={postSpokenLabel(post)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          {content}
        </Pressable>
      ) : (
        content
      )}

      <PostResearchLinks links={post.researchLinks ?? []} onOpen={onOpenResearch} />

      {symbols.length + topics.length + otherFiles > 0 ? (
        <View style={styles.chips}>
          {symbols.map((symbol) => {
            const action = symbolAction(symbol);
            return (
              <SymbolChip
                key={symbol}
                symbol={symbol}
                onPress={action ?? undefined}
                accessibilityLabel={texts.postOpenStock(symbol)}
              />
            );
          })}
          {topics.map((topic) => (
            <Badge key={topic.slug} label={topic.name} tone="connect" pill />
          ))}
          {otherFiles > 0 ? <Badge label={texts.postOtherFiles(otherFiles)} pill /> : null}
        </View>
      ) : null}

      {picture ? (
        <View style={styles.edgeToEdge}>
          <PostPicture postId={post.postId} picture={picture} authorName={post.author.displayName} onPress={onOpen} />
        </View>
      ) : null}

      {moderation ? null : (
        <View style={styles.actions}>
          <PostAction
            icon={liked ? 'heart-fill' : 'heart'}
            iconColor={liked ? colors.primaryInk : colors.ink2}
            label={likeLabel(post)}
            onPress={onLike}
            disabled={likeBusy}
            selected={liked}
            hint={texts.postLikeHint}
          />
          <PostAction icon="chat-circle" label={texts.postReply(post.replyCount ?? 0)} onPress={onReply} />
          <View style={styles.flex} />
          {post.isMine ? null : <PostAction icon="flag" label={texts.postReport} onPress={onReport} />}
        </View>
      )}
    </View>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  /** Frame C1 "Postingan": padding 16/20, jarak 12. */
  card: {
    marginHorizontal: cardMargin,
    paddingTop: space.s20,
    paddingHorizontal: space.s20,
    gap: space.s12,
    borderRadius: radius.card,
    backgroundColor: colors.panel,
  },
  cardEnd: {
    paddingBottom: space.s20,
  },
  content: {
    gap: space.s12,
  },
  author: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
  },
  authorLink: {
    flex: 1,
    minHeight: minTouchSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
  },
  flex: {
    flex: 1,
  },
  note: {
    padding: space.s12,
    borderRadius: radius.r8,
    backgroundColor: colors.warningSoft,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s4,
    paddingTop: space.s4,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.s8,
  },
  /** Gambar mengabaikan padding kartu. */
  edgeToEdge: {
    marginHorizontal: -space.s20,
  },
  /** Di layar sempit atau dengan teks besar, aksi terakhir pindah ke baris berikutnya. */
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.s12,
    paddingBottom: space.s4,
  },
  pressed: {
    opacity: 0.6,
  },
});
