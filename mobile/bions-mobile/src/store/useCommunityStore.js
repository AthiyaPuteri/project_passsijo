import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import * as communityService from '../services/communityService';
import { useAuthStore } from './useAuthStore';

/**
 * Konteks Komunitas untuk sesi ini:
 * - `profile`: profil publik saya (GET /me/profile). status 'none' = belum punya profil.
 * - `heldPostIds`: postingan saya yang masih ditinjau moderator. Feed (GET /feed) hanya berisi yang terbit,
 *   jadi id-nya disimpan di memori supaya postingan itu tetap tampil untuk saya dengan label
 *   "Menunggu tinjauan" (frame C1). Hilang saat keluar atau saat sudah terbit.
 *
 * status: 'idle' | 'loading' | 'ready' | 'none' | 'error'
 */
const initial = { status: 'idle', profile: null, error: null, heldPostIds: [] };

let controller = null;

export const useCommunityStore = create(immer((set) => ({
  ...initial,

  loadProfile: async () => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    set({ status: 'loading', error: null });
    try {
      const profile = await communityService.getMyProfile(current.signal);
      if (current !== controller) return;
      set({ status: profile ? 'ready' : 'none', profile, error: null });
    } catch (failure) {
      if (failure.name === 'AbortError' || current !== controller) return;
      set({ status: 'error', error: failure });
    }
  },

  /** Profil yang baru disimpan server (PUT /me/profile). */
  setProfile: (profile) => set({ status: 'ready', profile, error: null }),

  addHeldPost: (postId) =>
    set((state) => {
      state.heldPostIds = [postId, ...state.heldPostIds.filter((id) => id !== postId)];
    }),

  /** @param {number[]} postIds Postingan yang sudah terbit atau tidak ditemukan lagi. */
  dropHeldPosts: (postIds) =>
    set((state) => {
      state.heldPostIds = state.heldPostIds.filter((id) => !postIds.includes(id));
    }),

  reset: () => {
    controller?.abort();
    controller = null;
    set(initial);
  },
})));

useAuthStore.subscribe((state, previous) => {
  if (previous.status === 'signedIn' && state.status !== 'signedIn') useCommunityStore.getState().reset();
});
