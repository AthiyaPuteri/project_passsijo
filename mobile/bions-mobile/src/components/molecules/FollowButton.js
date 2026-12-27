import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { useAuthorRelation } from '../../hooks/useCommunityData';
import { texts } from '../../i18n/texts';
import { setFollow } from '../../services/communityService';
import { minTouchSize, radius, space, useTheme } from '../../theme';
import { errorMessage } from '../../utils/errors';
import AppText from '../atoms/AppText';
import PressFace from '../atoms/PressFace';

/** Tinggi yang terlihat; area tekan diperluas ke 48 lewat hitSlop. */
const HEIGHT = 36;
const HIT_SLOP = (minTouchSize - HEIGHT) / 2;

/**
 * Tombol bergaris "Ikuti" / "Mengikuti" untuk penulis postingan.
 * Status awal dari GET /profiles/{handle}; setelah ditekan, status dari jawaban PUT/DELETE /follow
 * (tanpa optimistic update). Tidak tampil sampai status diketahui, atau bila saya memblokir penulis.
 *
 * @param {object} props
 * @param {{ handle: string, displayName: string }} props.author
 * @param {boolean} props.enabled false bila ini tulisan saya atau profil saya belum jelas.
 * @param {boolean} [props.needsProfile=false] Saya belum punya profil: "Ikuti" tampil dan mengarahkan ke pembuatan profil.
 * @param {import('../../services/communityService').Relation} [props.known] Hubungan yang sudah diketahui dari daftar; profilnya tidak dibaca lagi.
 * @param {number} [props.reloadKey]
 * @param {() => void} props.onNeedProfile
 * @returns {JSX.Element | null}
 */
export default function FollowButton({ author, enabled, needsProfile = false, known, reloadKey, onNeedProfile }) {
  const { colors, styles } = useTheme(makeStyles);
  const relationQuery = useAuthorRelation(author.handle, enabled && !needsProfile && !known, reloadKey);
  const [relation, setRelation] = useState(known ?? null);
  const [isBusy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => setRelation(known ?? relationQuery.data), [known, relationQuery.data]);

  if (enabled && needsProfile) {
    return (
      <PressFace
        onPress={onNeedProfile}
        hitSlop={HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel={texts.follow}
        accessibilityHint={texts.followHint(author.displayName)}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <AppText variant="small" color={colors.ink}>
          {texts.follow}
        </AppText>
      </PressFace>
    );
  }
  if (!enabled || !relation || relation.blocking) return null;
  const following = relation.following;

  async function toggle() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      setRelation(await setFollow(author.handle, !following));
    } catch (failure) {
      if (failure.code === 'PROFILE_REQUIRED') onNeedProfile();
      else Alert.alert(texts.postActionFailed, errorMessage(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <PressFace
      onPress={toggle}
      hitSlop={HIT_SLOP}
      disabled={isBusy}
      accessibilityRole="button"
      accessibilityLabel={following ? texts.following : texts.follow}
      accessibilityHint={following ? texts.unfollowHint(author.displayName) : texts.followHint(author.displayName)}
      accessibilityState={{ selected: following, disabled: isBusy }}
      style={({ pressed }) => [styles.button, (pressed || isBusy) && styles.pressed]}
    >
      <AppText variant="small" color={following ? colors.ink2 : colors.ink}>
        {following ? texts.following : texts.follow}
      </AppText>
    </PressFace>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  button: {
    minHeight: HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: space.s16,
    borderWidth: 1,
    borderColor: colors.ink3,
    borderRadius: radius.pill,
  },
  pressed: {
    opacity: 0.5,
  },
});
