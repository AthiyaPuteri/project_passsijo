import { useReadResource } from '../../hooks/useReadResource.js';
import { useLanguage } from '../../i18n/index.js';
import { getLegalApi } from '../../services/readTransport.js';

/**
 * The approved text of the terms or the privacy policy, from the server: the ONE source for the terms step of the onboarding and for /terms and /privacy, so they never show different texts.
 *
 * @param {'terms' | 'privacy'} name
 * @param {{ enabled?: boolean, version?: number }} [options] `version`: the version the text must belong to; a text of another version is not shown, because an acceptance is recorded for one version
 * @returns {{ content: { title: string, intro: string, sections: { title: string, text: string }[], text: string, draft: boolean } | null, status: 'loading' | 'error' | 'ready', error: unknown, refresh: () => Promise<void>, retrying: boolean }}
 *   `content` is null while there is no approved text
 */
export function useLegalText(name, { enabled = true, version } = {}) {
  const language = useLanguage();
  const read = useReadResource(({ signal }) => getLegalApi().getLegalText({ signal }), { enabled, key: `legal:${version ?? ''}` });
  const legal = read.data !== null && (version === undefined || read.data.version === version) ? read.data : null;
  return {
    content: legal ? { ...legal[name][language], draft: legal.draft } : null,
    status: read.hasLoaded || !enabled ? 'ready' : read.error ? 'error' : 'loading',
    error: read.error,
    refresh: read.refresh,
    retrying: read.isLoading,
  };
}
