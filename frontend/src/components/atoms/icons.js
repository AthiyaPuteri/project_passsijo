/**
 * Registry of icons: name → original FigCraft SVG file in public/assets/icons/.
 * Only icons that are used are listed; add a name here (and copy the unchanged SVG) when a batch needs it.
 */
export const ICON_FILES = {
  search: 'icon-search.svg',
  info: 'icon-info.svg',
  // Batch 7 (navigation and header): unchanged FigCraft SVGs.
  bell: 'icon-bell.svg',
  'chevron-down': 'icon-chevron-down.svg',
  home: 'icon-home.svg',
  community: 'icon-community.svg',
  support: 'icon-support.svg',
  research: 'icon-research.svg',
  settings: 'icon-settings.svg',
  documents: 'icon-documents.svg',
  market: 'icon-market.svg',
  logout: 'icon-logout.svg',
  funds: 'icon-funds.svg',
  watchlist: 'icon-watchlist.svg',
};

/**
 * @param {string} name
 * @returns {string | null} URL of the SVG asset, or null for an unknown name
 */
export function iconUrl(name) {
  if (typeof name !== 'string' || !Object.hasOwn(ICON_FILES, name)) return null;
  return `${import.meta.env.BASE_URL}assets/icons/${ICON_FILES[name]}`;
}
