import { useCallback, useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { useLanguage } from '../../i18n/index.js';
import { getSettingsApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { getConsentText } from '../legal/legalContent.js';
import { describeAccount, describeConsents, summarizeChannels } from './settingsModel.js';
import { useSettingChanges } from './useSettingChanges.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/** The state of one read for a panel: loading | error | ready (+ stale). Never keeps data of another session: useReadResource clears it when the authentication generation changes. */
function toSection(read, build, language) {
  const base = { stale: false, error: null, retry: read.refresh, retrying: read.isLoading };
  if (read.error && !read.hasLoaded) return { ...base, status: 'error', error: read.error, errorMessage: describeSectionError(read.error, language), data: null };
  if (!read.hasLoaded) return { ...base, status: 'loading', data: null };
  return { ...base, status: 'ready', stale: read.isStale, data: build(read.data, language) };
}

function useSettingsRead(key, load, build) {
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(load, { key, context: authContext, getContext: authContextNow });
  const language = useLanguage();
  return useMemo(() => toSection(read, build, language), [read, build, language]);
}

const buildAccount = describeAccount;
const buildPreferences = (preferences, language) => ({ channels: summarizeChannels(preferences, language), offered: preferences.length > 0 });
const buildConsents = (consents, language) => ({ rows: describeConsents(consents, getConsentText, language) });

/** The account of the Profil tab: GET /me, read-only (K3). Not the Community profile. */
export function useAccountProfile() {
  const api = getSettingsApi();
  return useSettingsRead('settings:account', ({ signal }) => api.getAccount({ signal }), buildAccount);
}

/** The Notifikasi & izin tab: the switches and the consents, two independent reads (one failing does not hide the other), and their changes. */
export function useNotificationSettings() {
  const api = getSettingsApi();
  const preferences = useSettingsRead('settings:preferences', ({ signal }) => api.listNotificationPreferences({ signal }), buildPreferences);
  const consents = useSettingsRead('settings:consents', ({ signal }) => api.listConsents({ signal }), buildConsents);
  const readPreferences = preferences.retry;
  const readConsents = consents.retry;
  const refresh = useCallback(() => Promise.all([readPreferences(), readConsents()]), [readPreferences, readConsents]);
  return { preferences, consents, changes: useSettingChanges(refresh) };
}
