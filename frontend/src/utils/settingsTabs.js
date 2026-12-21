/**
 * The tabs of /app/settings (Batch 17d; FigCraft s30 Profil, s31 Perangkat & sesi, s32 Notifikasi & izin) as the ADDRESS holds them: `?tab=devices`. "profile" is the default and has no parameter.
 * Anything else is ignored and reported, so a hand-edited address never selects something that does not exist.
 */
export const SETTINGS_TABS = Object.freeze([
  Object.freeze({ id: 'profile', label: 'Profil' }),
  Object.freeze({ id: 'devices', label: 'Perangkat & sesi' }),
  Object.freeze({ id: 'notifications', label: 'Notifikasi & izin' }),
]);

/**
 * @param {URLSearchParams} params
 * @returns {{ tab: string, invalidTab: boolean }}
 */
export function parseSettingsTab(params) {
  const raw = params.get('tab');
  const known = SETTINGS_TABS.some((tab) => tab.id === raw);
  return { tab: known ? raw : 'profile', invalidTab: raw !== null && !known };
}

/** The address search for a tab: no parameter for "profile". */
export function settingsTabSearch(tab) {
  return tab === 'profile' || !SETTINGS_TABS.some((item) => item.id === tab) ? {} : { tab };
}
