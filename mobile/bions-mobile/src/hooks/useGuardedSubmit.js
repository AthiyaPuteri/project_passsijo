import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { onlineManager, useMutation } from '@tanstack/react-query';
import { refreshAfter } from '../query/queryClient';
import { whyNotSend } from '../query/sendGuard';
import { ApiError } from '../services/apiClient';
import { useAccountStore } from '../store/useAccountStore';
import { useAuthStore } from '../store/useAuthStore';

/**
 * Satu pintu untuk mengonfirmasi order atau dana (guide v1.3 §6.4 dan §10.2). Tombol dan geser memanggil `confirm` yang
 * sama, jadi satu tinjauan paling banyak menghasilkan satu kiriman:
 * - kunci sinkron dipasang sebelum menunggu apa pun, dan tidak dilepas lagi setelah server menjawab pasti;
 * - offline, app tidak di depan, pemilik berganti, atau tinjauan terlalu lama: ditolak sebelum ada request;
 * - tidak diulang otomatis dan tidak diantrekan (queryClient: mutations).
 * Selama menunggu server, keluar dari layar (tombol kembali, gestur, Android back) ditahan. Gestur iOS dimatikan lewat opsi
 * layar, karena native-stack tidak bisa membatalkannya di tengah jalan.
 *
 * @template T
 * @param {object} options
 * @param {any} options.navigation
 * @param {boolean} options.isReady false selama tinjauan belum lengkap atau ditolak server.
 * @param {{ userId: number|null, accountId: number|null, paperRunId: number|null }} options.owner Yang ditinjau.
 * @param {number|null} [options.reviewedAt]
 * @param {'order'|'transfer'} options.change Data yang dimuat ulang setelah diterima.
 * @param {() => Promise<T & { kind: string, error?: any }>} options.submit submitOrder atau submitTransfer.
 * @param {(outcome: T) => void} options.onOutcome Hasil selain 'retryable'.
 * @param {() => void} [options.onStale] Tinjauan terlalu lama: muat ulang angkanya.
 * @returns {{ confirm: () => Promise<void>, isSubmitting: boolean, error: any }}
 */
export function useGuardedSubmit({ navigation, isReady, owner, reviewedAt = null, change, submit, onOutcome, onStale }) {
  const lock = useRef(false);
  const isWaiting = useRef(false);
  const [error, setError] = useState(null);
  const latest = useRef({});
  latest.current = { isReady, owner, reviewedAt, change, submit, onOutcome, onStale };
  const { mutateAsync, isPending } = useMutation({ mutationFn: () => latest.current.submit() });

  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !isPending });
  }, [navigation, isPending]);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (isWaiting.current) event.preventDefault();
      }),
    [navigation],
  );

  const confirm = useCallback(async () => {
    const review = latest.current;
    if (lock.current || !review.isReady) return;
    const { activeAccountId, activePaperRunId } = useAccountStore.getState();
    const { status, user } = useAuthStore.getState();
    const refusal = whyNotSend({
      appState: AppState.currentState,
      isOnline: onlineManager.isOnline(),
      isSameOwner:
        status === 'signedIn' &&
        user?.userId === review.owner.userId &&
        activeAccountId === review.owner.accountId &&
        activePaperRunId === review.owner.paperRunId,
      reviewedAt: review.reviewedAt,
    });
    if (refusal === 'APP_INACTIVE') return;
    if (refusal) {
      setError(new ApiError({ code: refusal }));
      if (refusal === 'REVIEW_STALE') review.onStale?.();
      return;
    }

    lock.current = true;
    isWaiting.current = true;
    setError(null);
    let outcome;
    try {
      outcome = await mutateAsync();
    } catch (failure) {
      // Gagal sebelum request terkirim (mis. penyimpanan perangkat): tidak ada yang dibuat di server.
      outcome = { kind: 'retryable', error: failure };
    } finally {
      isWaiting.current = false;
    }
    if (outcome.kind === 'retryable') {
      lock.current = false;
      setError(outcome.error);
      return;
    }
    if (outcome.kind === 'accepted') refreshAfter(review.change);
    review.onOutcome(outcome);
  }, [mutateAsync]);

  return { confirm, isSubmitting: isPending, error };
}
