import { useReadResource } from '../../hooks/useReadResource.js';
import { getProfileApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/** The context of a profile read: who is signed in. The community knows no account and no run. */
export function useAuthContext() {
  return { context: useAuthStore((state) => `auth:${state.generation}`), getContext: authContextNow };
}

/** A profile read as the state a screen draws. `gone` is what an answer without a profile means: none of mine yet, or nobody has this handle. */
export function profileSection(read, gone) {
  const base = { data: read.data, error: read.error, stale: read.isStale, retry: read.refresh, retrying: read.isLoading && read.error !== null };
  if (read.hasLoaded) return { ...base, status: read.data === null ? gone : 'ready' };
  if (read.error?.code === 'PROFILE_NOT_FOUND') return { ...base, status: gone };
  return { ...base, status: read.error ? 'error' : 'loading' };
}

/** Whether I have a community profile, and which (GET /me/profile): the server asks for one before anybody writes or reacts. @returns the section; `none` means there is none yet */
export function useMyProfile() {
  const who = useAuthContext();
  return profileSection(useReadResource(({ signal }) => getProfileApi().getMyProfile({ signal }), { key: 'profile:mine', ...who }), 'none');
}

/**
 * My community profile, the way others see it: GET /me/profile, then GET /profiles/{handle} for the numbers. Read when it is needed (the profile card asks only while it is open) and kept nowhere.
 * @param {{ enabled?: boolean }} [options]
 */
export function useOwnProfile({ enabled = true } = {}) {
  const who = useAuthContext();
  return profileSection(useReadResource(({ signal }) => getProfileApi().getOwnProfile({ signal }), { key: 'profile:me', enabled, ...who }), 'none');
}
