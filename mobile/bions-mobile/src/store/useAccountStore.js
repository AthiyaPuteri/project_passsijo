import { create } from 'zustand';
import * as accountService from '../services/accountService';
import { useAuthStore } from './useAuthStore';

/**
 * Konteks akun dan run aktif (guide §7.2, MB-D14).
 * Diisi dari GET /accounts: akun ACTIVE pertama yang punya `activeRun`.
 * Catatan: guide menyebut GET /accounts/{id}/runs, tetapi di OpenAPI 0.11.0 path itu hanya POST
 * (reset simulasi). Run aktif sudah ada di respons /accounts.
 *
 * status: 'idle' | 'loading' | 'ready' | 'empty' | 'error'
 */
const initial = {
  status: 'idle',
  activeAccountId: null,
  /** ID run untuk request. Yang ditampilkan ke pengguna adalah `activeRunNumber`. */
  activePaperRunId: null,
  activeRunNumber: null,
  accountLabel: null,
  /** Waktu mulai run aktif (ISO), untuk "Run 2, sejak 1 Des 2026" di Profil. */
  runStartedAt: null,
  error: null,
};

let controller = null;

export const useAccountStore = create((set) => ({
  ...initial,

  /**
   * Muat ulang konteks akun, mis. saat layar ditarik (run baru bisa dimulai dari web). Bila akun sudah ada,
   * status tetap 'ready' selama memuat dan saat gagal, supaya layar tidak berkedip atau kosong.
   */
  load: async () => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    set((state) => ({ status: state.status === 'ready' ? 'ready' : 'loading', error: null }));
    try {
      const accounts = await accountService.getAccounts(current.signal);
      const account = accounts.find((item) => item.status === 'ACTIVE' && item.activeRun) ?? null;
      if (current !== controller) return;
      if (!account) {
        set({ ...initial, status: 'empty' });
        return;
      }
      set({
        status: 'ready',
        activeAccountId: account.accountId,
        activePaperRunId: account.activeRun.paperRunId,
        activeRunNumber: account.activeRun.runNumber ?? null,
        accountLabel: account.label,
        runStartedAt: account.activeRun.startedAt ?? null,
        error: null,
      });
    } catch (failure) {
      if (failure.name === 'AbortError' || current !== controller) return;
      set((state) => ({ status: state.status === 'ready' ? 'ready' : 'error', error: failure }));
    }
  },

  reset: () => {
    controller?.abort();
    controller = null;
    set(initial);
  },
}));

/**
 * Kas dan kinerja dijawab server untuk run yang aktif di sana. Bila itu bukan run yang diketahui app (run baru dimulai di
 * web), konteks akun dimuat ulang, supaya nomor run dan daftar order ikut berganti.
 *
 * @template {{ paperRunId?: number }} T
 * @param {T} answer
 * @returns {T}
 */
export function followRun(answer) {
  const { activePaperRunId, load } = useAccountStore.getState();
  if (activePaperRunId != null && answer?.paperRunId != null && answer.paperRunId !== activePaperRunId) load();
  return answer;
}

// Saat keluar (atau sesi berakhir), konteks akun dibuang (guide §7.3).
useAuthStore.subscribe((state, previous) => {
  if (previous.status === 'signedIn' && state.status !== 'signedIn') {
    useAccountStore.getState().reset();
  }
});
